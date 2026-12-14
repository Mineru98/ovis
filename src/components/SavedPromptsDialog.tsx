/**
 * The composer's saved prompts (the library button left of Send): a list shared by every device of this server
 * (shared/saved-prompts.ts, synced prompt by prompt in lib/savedPrompts.ts). A change the server has not taken says
 * why beside the prompt, with Retry; one another device made to the same prompt first lets the user keep either. A tap on a prompt puts its text into the composer and closes the dialog, never sending
 * it; holding its title for SAVED_PROMPT_HOLD_MS copies the text instead, for a terminal pane, and says so. A row's
 * handle reorders the list, by a drag or the arrow keys.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { GripVertical, Pencil, Plus, Trash2, X } from "lucide-react";

import "./SavedPromptsDialog.css";

import type { SavedPrompt } from "../../shared/saved-prompts.ts";
import { copyText } from "../lib/clipboard.ts";
import { useT } from "../lib/i18n.ts";
import { savedPrompts, useSavedPrompts, type SavedPromptClash, type SavedPromptFailure } from "../lib/savedPrompts.ts";
import { ApiError } from "../lib/api.ts";
import { userErrorMessage } from "../lib/userError.ts";
import { MAX_SAVED_PROMPT_BYTES, MAX_SAVED_PROMPTS } from "../../shared/saved-prompts.ts";
import { edgeScrollStep } from "../lib/touchReorder.ts";
import { nativeModalOver, useFocusTrap } from "../lib/useFocusTrap.ts";
import { usePhoneSheetBack } from "../lib/sheetHistory.ts";
import { ConfirmDialog } from "./ConfirmDialog.tsx";

/** holding a prompt's title this long copies the prompt in place of putting it into the composer */
export const SAVED_PROMPT_HOLD_MS = 600;
/** a finger that moves farther than this while held is scrolling the list, not holding */
const HOLD_SLOP = 8;
/** how long the copied note stays */
const NOTE_MS = 1600;

interface Props {
  onInsert: (prompt: string) => void;
  onClose: () => void;
}

interface Draft { id: string | null; title: string; prompt: string }

export function SavedPromptsDialog({ onInsert, onClose }: Props) {
  const t = useT();
  const id = useId();
  const { prompts, failures, clashes, unsent, unsupported } = useSavedPrompts();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<SavedPrompt | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const inserted = useRef(false);
  const titleField = useRef<HTMLInputElement>(null);
  const surface = useFocusTrap<HTMLDivElement>(true, { shouldRestore: () => !inserted.current });
  usePhoneSheetBack(() => { if (removing) return false; onClose(); });

  const hold = useRef<{ timer: number; x: number; y: number; fired: boolean } | null>(null);
  /** the prompt held past the hold time: drawn pressed, so the user knows lifting copies it */
  const [held, setHeld] = useState<string | null>(null);
  const noteTimer = useRef(0);
  const endHold = (): void => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
    setHeld(null);
  };
  useEffect(() => () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    window.clearTimeout(noteTimer.current);
  }, []);
  useEffect(() => { if (draft) titleField.current?.focus(); }, [draft?.id, draft === null]);

  const list = useRef<HTMLUListElement>(null);
  const dragging = useRef<{ id: string; pointerId: number; y: number; frame: number } | null>(null);
  /** the handle drag as drawn: `to` is the place in the list a lift now would give the prompt */
  const [drag, setDrag] = useState<{ id: string; to: number } | null>(null);
  /** the prompt just moved here: React can blur a row it moves and the list does not follow it, so both are put back */
  const followed = useRef<string | null>(null);
  const [moved, setMoved] = useState("");

  const endDrag = (): void => {
    if (dragging.current) window.cancelAnimationFrame(dragging.current.frame);
    dragging.current = null;
    setDrag(null);
  };
  // a drag is over the rows as drawn: it ends when another device changes which or where they are, when the form
  // takes their place, and with the dialog
  const order = prompts.map((entry) => entry.id).join(" ");
  useEffect(() => endDrag, [order, draft === null]);
  useLayoutEffect(() => {
    if (followed.current === null) return;
    const handle = list.current?.querySelector<HTMLElement>(`[data-grip="${followed.current}"]`);
    handle?.focus();
    handle?.parentElement?.scrollIntoView({ block: "nearest" });
    followed.current = null;
  }, [order]);

  /** past every other row whose middle is above the pointer */
  const placeAt = (entryId: string, y: number): number => [...list.current!.children].filter((row, index) => {
    const box = row.getBoundingClientRect();
    return prompts[index]?.id !== entryId && y > box.top + box.height / 2;
  }).length;

  const move = (entryId: string, to: number): boolean => {
    const from = prompts.findIndex((entry) => entry.id === entryId);
    if (from < 0 || to === from || to < 0 || to >= prompts.length) return false;
    const next = prompts.filter((entry) => entry.id !== entryId);
    next.splice(to, 0, prompts[from]!);
    followed.current = entryId;
    savedPrompts.reorder(next.map((entry) => entry.id));
    return true;
  };

  const scrollAtEdge = (): void => {
    const held = dragging.current;
    const body = list.current?.parentElement;
    if (!held || !body) return;
    held.frame = 0;
    const box = body.getBoundingClientRect();
    const step = edgeScrollStep(held.y, box.top, box.bottom);
    if (step === 0) return;
    body.scrollTop += step;
    setDrag({ id: held.id, to: placeAt(held.id, held.y) });
    held.frame = window.requestAnimationFrame(scrollAtEdge);
  };

  const startDrag = (event: ReactPointerEvent<HTMLButtonElement>, entryId: string): void => {
    if (!event.isPrimary || event.button !== 0) return;
    endDrag();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = { id: entryId, pointerId: event.pointerId, y: event.clientY, frame: 0 };
    setDrag({ id: entryId, to: prompts.findIndex((entry) => entry.id === entryId) });
  };

  const moveDrag = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const held = dragging.current;
    if (held?.pointerId !== event.pointerId) return;
    held.y = event.clientY;
    setDrag({ id: held.id, to: placeAt(held.id, held.y) });
    if (held.frame === 0) held.frame = window.requestAnimationFrame(scrollAtEdge);
  };

  const drop = (event: ReactPointerEvent<HTMLButtonElement>): void => {
    const held = dragging.current;
    if (held?.pointerId !== event.pointerId) return;
    const to = placeAt(held.id, event.clientY);
    endDrag();
    move(held.id, to);
  };

  const step = (event: ReactKeyboardEvent, entry: SavedPrompt, index: number): void => {
    if ((event.key !== "ArrowUp" && event.key !== "ArrowDown") || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const to = event.key === "ArrowUp" ? index - 1 : index + 1;
    if (!move(entry.id, to)) return;
    setMoved(t("Moved “{title}” to {position} of {total}", { title: entry.title, position: to + 1, total: prompts.length }));
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      // an Escape that ends an IME composition is the composition's, not the dialog's
      if (event.key !== "Escape" || event.isComposing || event.keyCode === 229 || removing || nativeModalOver(surface.current)) return;
      event.stopPropagation();
      event.preventDefault();
      if (dragging.current) endDrag();
      else if (draft) setDraft(null);
      else onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [draft, onClose, removing]);

  const say = (text: string): void => {
    window.clearTimeout(noteTimer.current);
    setNote(text);
    noteTimer.current = window.setTimeout(() => setNote(null), NOTE_MS);
  };

  const startHold = (event: ReactPointerEvent<HTMLButtonElement>, entry: SavedPrompt): void => {
    endHold();
    if (!event.isPrimary || event.button !== 0) return;
    const held = { x: event.clientX, y: event.clientY, fired: false, timer: 0 };
    hold.current = held;
    held.timer = window.setTimeout(() => {
      if (hold.current !== held) return;
      held.fired = true;
      setHeld(entry.id);
    }, SAVED_PROMPT_HOLD_MS);
  };

  // the copy itself waits for the lift: a clipboard write begun from a timer is outside the gesture, which Safari
  // (and the copy command a plain-HTTP address falls back to) refuses
  const liftHold = (event: ReactPointerEvent<HTMLButtonElement>, entry: SavedPrompt): void => {
    setHeld(null);
    if (!hold.current?.fired) { endHold(); return; }
    void copyText(entry.prompt, event.currentTarget).then((copied) => say(copied ? t("Prompt copied") : t("Couldn't copy the prompt")));
  };

  const pick = (entry: SavedPrompt, keyboard: boolean): void => {
    const held = hold.current;
    endHold();
    // the click a held press still sends on its lift is the hold's; a key's click (detail 0) always picks
    if (held?.fired && !keyboard) return;
    inserted.current = true;
    onInsert(entry.prompt);
    onClose();
  };

  const save = (): void => {
    if (!draft || draft.title.trim() === "" || draft.prompt.trim() === "") return;
    savedPrompts.save({ id: draft.id, title: draft.title, prompt: draft.prompt });
    setDraft(null);
  };

  const failureText = (failure: SavedPromptFailure, title: string): string => {
    const code = failure.error instanceof ApiError ? failure.error.code : null;
    if (code === "too_large") return t("“{title}” is larger than {size} KB and was not saved.", { title, size: MAX_SAVED_PROMPT_BYTES / 1024 });
    if (code === "too_many") return t("At most {count} prompts can be saved; “{title}” was not saved.", { count: MAX_SAVED_PROMPTS, title });
    if (failure.kind === "order") return t("The new order was not saved: {reason}", { reason: userErrorMessage(failure.error).message });
    return failure.kind === "delete"
      ? t("“{title}” was not deleted on the server: {reason}", { title, reason: userErrorMessage(failure.error).message })
      : t("“{title}” was not saved on the server: {reason}", { title, reason: userErrorMessage(failure.error).message });
  };
  const failureView = (failure: SavedPromptFailure, title: string) => (
    <div className="saved-prompt-problem" role="alert">
      <p>{failureText(failure, title)}</p>
      <p className="saved-prompt-problem-note">{failure.transient ? t("Kept on this device and sent once the server can be reached.") : t("Kept on this device until it is sent or discarded.")}</p>
      <div className="saved-prompt-problem-actions">
        <button type="button" className="btn" onClick={() => savedPrompts.retry()}>{t("Retry")}</button>
        <button type="button" className="btn" onClick={() => savedPrompts.discard(failure.id)}>{t("Discard")}</button>
      </div>
    </div>
  );
  const clashView = (clash: SavedPromptClash, title: string) => (
    <div className="saved-prompt-problem" role="alert">
      <p>{clash.current === null ? t("“{title}” was deleted on another device.", { title }) : t("“{title}” was changed on another device.", { title })}</p>
      <div className="saved-prompt-problem-actions">
        <button type="button" className="btn" onClick={() => savedPrompts.settle(clash.id, "mine")}>{clash.kind === "delete" ? t("Delete it anyway") : t("Keep mine")}</button>
        <button type="button" className="btn" onClick={() => savedPrompts.settle(clash.id, "theirs")}>{clash.current === null ? t("Delete it here too") : t("Take the other device's")}</button>
      </div>
    </div>
  );
  const titleOf = (id: string): string => prompts.find((entry) => entry.id === id)?.title ?? clashes.find((clash) => clash.id === id)?.current?.title ?? "";
  // a change to a prompt no longer in the list (its delete) still says why it is not on the server
  const loose = [...failures.filter((failure) => failure.id !== "order" && !prompts.some((entry) => entry.id === failure.id)).map((failure) => failureView(failure, titleOf(failure.id))),
    ...clashes.filter((clash) => !prompts.some((entry) => entry.id === clash.id)).map((clash) => clashView(clash, titleOf(clash.id)))];
  const orderFailure = failures.find((failure) => failure.id === "order");

  const complete = draft !== null && draft.title.trim() !== "" && draft.prompt.trim() !== "";
  const dragFrom = prompts.findIndex((entry) => entry.id === drag?.id);
  const dragClass = (index: number): string => {
    if (!drag || dragFrom < 0) return "";
    if (index === dragFrom) return " is-dragging";
    if (index !== drag.to) return "";
    return drag.to > dragFrom ? " is-drop-after" : " is-drop-before";
  };

  return createPortal(
    <div className="modal-scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={surface} className="modal saved-prompts-dialog" role="dialog" aria-modal="true" aria-labelledby={`${id}-title`} tabIndex={-1}>
        <header className="modal-header">
          <h2 className="modal-title" id={`${id}-title`}>{draft === null ? t("Saved prompts") : draft.id === null ? t("New prompt") : t("Edit prompt")}</h2>
          <button type="button" className="icon-button" aria-label={t("Close")} title={t("Close")} onClick={onClose}><X aria-hidden="true" /></button>
        </header>
        {draft === null ? (
          <>
            <div className="modal-body">
              {unsupported && <p className="saved-prompts-note">{t("This PC's Ovis is too old to keep saved prompts; they stay on this device.")}</p>}
              {orderFailure && failureView(orderFailure, "")}
              {loose.map((view, index) => <div key={index}>{view}</div>)}
              {prompts.length === 0
                ? <p className="saved-prompts-empty">{t("No saved prompts yet.")}</p>
                : (
                  <ul ref={list} className="saved-prompts-list" aria-label={t("Saved prompts")}>
                    {prompts.map((entry, index) => (
                      <li key={entry.id} className={`saved-prompt${dragClass(index)}`} data-unsent={unsent.has(entry.id) ? "" : undefined}>
                        {prompts.length > 1 && (
                          <button type="button" className="icon-button saved-prompt-grip" data-grip={entry.id}
                            aria-label={t("Reorder “{title}”", { title: entry.title })} title={t("Drag to reorder · ↑/↓")} aria-keyshortcuts="ArrowUp ArrowDown"
                            onPointerDown={(event) => startDrag(event, entry.id)}
                            onPointerMove={moveDrag}
                            onPointerUp={drop}
                            onPointerCancel={endDrag}
                            onLostPointerCapture={endDrag}
                            // a long press on the handle is a drag about to start, not the browser's menu
                            onContextMenu={(event) => event.preventDefault()}
                            onKeyDown={(event) => step(event, entry, index)}>
                            <GripVertical aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="saved-prompt-use"
                          data-held={held === entry.id ? "" : undefined}
                          title={t("Tap to put it in the message box. Hold to copy it.")}
                          onPointerDown={(event) => startHold(event, entry)}
                          onPointerMove={(event) => {
                            const held = hold.current;
                            if (held && !held.fired && Math.hypot(event.clientX - held.x, event.clientY - held.y) > HOLD_SLOP) endHold();
                          }}
                          onPointerUp={(event) => liftHold(event, entry)}
                          onPointerLeave={() => { if (hold.current && !hold.current.fired) endHold(); }}
                          onPointerCancel={endHold}
                          // a touch held on the row is the hold's, not the browser's own menu
                          onContextMenu={(event) => { if (hold.current) event.preventDefault(); }}
                          onClick={(event) => pick(entry, event.detail === 0)}
                        >
                          <span className="saved-prompt-title">{entry.title}</span>
                          <span className="saved-prompt-preview">{entry.prompt}</span>
                        </button>
                        <button type="button" className="icon-button" aria-label={t("Edit “{title}”", { title: entry.title })} title={t("Edit prompt")}
                          onClick={() => setDraft({ id: entry.id, title: entry.title, prompt: entry.prompt })}>
                          <Pencil aria-hidden="true" />
                        </button>
                        <button type="button" className="icon-button" aria-label={t("Delete “{title}”", { title: entry.title })} title={t("Delete")}
                          onClick={() => setRemoving(entry)}>
                          <Trash2 aria-hidden="true" />
                        </button>
                        {failures.filter((failure) => failure.id === entry.id).map((failure) => <div key="failure" className="saved-prompt-problem-row">{failureView(failure, entry.title)}</div>)}
                        {clashes.filter((clash) => clash.id === entry.id).map((clash) => <div key="clash" className="saved-prompt-problem-row">{clashView(clash, entry.title)}</div>)}
                      </li>
                    ))}
                  </ul>
                )}
              {note !== null && <p className="saved-prompts-note" role="status">{note}</p>}
              <p className="visually-hidden" aria-live="polite" aria-atomic="true">{moved}</p>
            </div>
            <footer className="modal-footer">
              <button type="button" className="btn" onClick={() => setDraft({ id: null, title: "", prompt: "" })}><Plus aria-hidden="true" />{t("New prompt")}</button>
            </footer>
          </>
        ) : (
          <form className="saved-prompts-form" onSubmit={(event) => { event.preventDefault(); save(); }}>
            <div className="modal-body">
              <label className="saved-prompts-field">
                <span className="saved-prompts-label">{t("Title")}</span>
                <input ref={titleField} className="input" required value={draft.title} aria-label={t("Title")}
                  onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
              </label>
              <label className="saved-prompts-field">
                <span className="saved-prompts-label">{t("Prompt")}</span>
                <textarea className="input saved-prompt-text" required rows={6} value={draft.prompt} aria-label={t("Prompt")}
                  onChange={(event) => setDraft({ ...draft, prompt: event.target.value })} />
              </label>
            </div>
            <footer className="modal-footer">
              <button type="button" className="btn" onClick={() => setDraft(null)}>{t("Cancel")}</button>
              <button type="submit" className="btn btn-primary" disabled={!complete} aria-label={t("Save prompt")}>{t("Save")}</button>
            </footer>
          </form>
        )}
      </div>
      {removing && <ConfirmDialog
        title={t("Delete this prompt?")}
        body={removing.title}
        confirmLabel={t("Delete")}
        onConfirm={async () => { savedPrompts.remove(removing.id); setRemoving(null); }}
        onClose={() => setRemoving(null)}
      />}
    </div>,
    document.body,
  );
}
