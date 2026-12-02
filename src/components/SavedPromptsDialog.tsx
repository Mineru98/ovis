/**
 * The composer's saved prompts (the library button left of Send): a list shared by every device of this server
 * (shared/saved-prompts.ts). A tap on a prompt puts its text into the composer and closes the dialog, never sending
 * it; holding its title for SAVED_PROMPT_HOLD_MS copies the text instead, for a terminal pane, and says so.
 */
import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { Pencil, Plus, Trash2, X } from "lucide-react";

import "./SavedPromptsDialog.css";

import type { SavedPrompt } from "../../shared/saved-prompts.ts";
import { copyText } from "../lib/clipboard.ts";
import { useT } from "../lib/i18n.ts";
import { useSettings } from "../lib/settings.ts";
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
  const { settings, update } = useSettings();
  const prompts = settings.savedPrompts;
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
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      // an Escape that ends an IME composition is the composition's, not the dialog's
      if (event.key !== "Escape" || event.isComposing || event.keyCode === 229 || removing || nativeModalOver(surface.current)) return;
      event.stopPropagation();
      event.preventDefault();
      if (draft) setDraft(null);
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
    const { title, prompt } = draft;
    update({ savedPrompts: draft.id === null
      ? [...prompts, { id: crypto.randomUUID(), title, prompt }]
      : prompts.map((entry) => entry.id === draft.id ? { ...entry, title, prompt } : entry) });
    setDraft(null);
  };

  const complete = draft !== null && draft.title.trim() !== "" && draft.prompt.trim() !== "";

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
              {prompts.length === 0
                ? <p className="saved-prompts-empty">{t("No saved prompts yet.")}</p>
                : (
                  <ul className="saved-prompts-list" aria-label={t("Saved prompts")}>
                    {prompts.map((entry) => (
                      <li key={entry.id} className="saved-prompt">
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
                      </li>
                    ))}
                  </ul>
                )}
              {note !== null && <p className="saved-prompts-note" role="status">{note}</p>}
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
        onConfirm={async () => { update({ savedPrompts: prompts.filter((entry) => entry.id !== removing.id) }); setRemoving(null); }}
        onClose={() => setRemoving(null)}
      />}
    </div>,
    document.body,
  );
}
