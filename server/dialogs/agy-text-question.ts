import { createHash } from "node:crypto";
import type { DialogReader } from "./registry.ts";
import { startScreenMetadata } from "../start-screen.ts";
import { ANSI_RE, KEY, SOLID_RULE_RE, cleanLine, findLastIndex, finishPrompt, joinWrapped, keySteps, own, screenWidth, type ParsedPrompt } from "./shared.ts";

/**
 * The question Antigravity CLI (`agy`) asks as plain text where its mode or skill has no ask_question tool: a block of its
 * reply, after which its turn ends and the pane is at rest (seen on 1.6.1, the ledger's text as the model wrote it):
 *
 *   [QUESTION] issue-create 성숙도 게이트
 *   저장소를 확인했습니다.
 *   GitHub 이슈를 먼저 등록하고 진행할까요?
 *   1. 이슈를 먼저 등록하고 진행 (권장) — 작업을 나누어 등록한 뒤 착수합니다.
 *   2. 이슈 등록 없이 바로 진행 — 현재 브랜치에서 바로 구현합니다.
 *   Other: 번호 대신 원하는 답을 문장으로 입력
 *   [/QUESTION]
 *
 * The screen indents the reply two columns, puts a blank row between the question and its choices, and wraps a long row
 * with no indent. Under the block stand only the composer, empty, between two rules, and the status row at rest:
 *
 *   ────────────────────────────────────────
 *   >
 *   ────────────────────────────────────────
 *   ? for shortcuts            auto · Gemini Neon · medium
 *
 * The question is answered in that composer, as any message: the choice's number (its words where the choices have none)
 * or the typed answer, then Enter.
 */
const OPEN_RE = /^\[QUESTION\](?:\s+(.*))?$/u;
const CLOSE = "[/QUESTION]";
const NUMBERED_RE = /^(\d+)[.)]\s+(.+)$/u;
const BULLET_RE = /^[-*•]\s+(.+)$/u;
const OTHER_RE = /^(?:[-*•]\s+)?Other\s*[:：]/iu;
/** where a choice's label ends and its description begins */
const DESCRIPTION_RE = /\s+[—–-]\s+/u;
const COMPOSER_RE = /^>\s*$/u;
const AT_REST_RE = /^\s*\? for shortcuts\s{2,}\S/u;
const BARE_AT_REST_RE = /^\s*\? for shortcuts\s*$/u;

type Choice = { label: string; description: string | null; answer: string };

/**
 * The block's rows (between its markers, the `[QUESTION]` row first) made a card: a choice row starts with its number, a
 * bullet, or, where neither shows, is any row under the last one asking (`?`); a row that starts none is the one above it
 * wrapped. `width`: the pane's, for joining a choice wrapped on the screen; 0 for the ledger's rows, which are whole. Choices
 * with no mark are read from the ledger alone: on the screen a choice wrapped onto a second row would read as two.
 */
export function agyTextQuestion(rows: readonly string[], width: number, source: string): ParsedPrompt | null {
  const header = OPEN_RE.exec(cleanLine(rows[0] ?? ""));
  if (!header) return null;
  const body = rows.slice(1).map(cleanLine).filter(Boolean);
  const otherAt = body.findIndex((row) => OTHER_RE.test(row));
  const asked = otherAt < 0 ? body : body.slice(0, otherAt);
  const numbered = asked.findIndex((row) => NUMBERED_RE.exec(row)?.[1] === "1");
  const bulleted = numbered < 0 ? asked.findIndex((row) => BULLET_RE.test(row)) : -1;
  const lastAsking = findLastIndex(asked, (row) => /[?？]$/u.test(row));
  const start = numbered >= 0 ? numbered : bulleted >= 0 ? bulleted : lastAsking + 1;
  // no question above the choices, or none asked where the choices have no mark
  if (start <= 0 || (numbered < 0 && bulleted < 0 && width > 0)) return null;

  const groups: { number: number | null; rows: string[] }[] = [];
  for (const row of asked.slice(start)) {
    const number = NUMBERED_RE.exec(row);
    const bullet = BULLET_RE.exec(row);
    if (numbered >= 0 && number) {
      if (Number(number[1]) !== groups.length + 1) return null;
      groups.push({ number: groups.length + 1, rows: [number[2]!] });
    } else if (bulleted >= 0 && bullet) groups.push({ number: null, rows: [bullet[1]!] });
    else if (numbered < 0 && bulleted < 0) groups.push({ number: null, rows: [row] });
    else groups.at(-1)!.rows.push(row);
  }
  const choices = groups.map(({ number, rows: lines }): Choice => {
    const text = width > 0 ? joinWrapped(lines, width) : lines.join(" ");
    const split = DESCRIPTION_RE.exec(text);
    const label = split ? text.slice(0, split.index).trim() : text;
    const description = split ? text.slice(split.index + split[0].length).trim() || null : null;
    return { label, description, answer: number === null ? label : String(number) };
  });
  if (choices.length === 0 || choices.some((choice) => !choice.label)) return null;
  const question = asked.slice(0, start).join("\n");
  const custom = otherAt >= 0 ? choices.length : null;
  const typed = (text: string): string => text.replace(/\s*\r?\n\s*/g, " ").trim();
  const parsed = finishPrompt("agy", {
    kind: "question",
    title: header[1]?.trim() || own("Question"),
    question,
    body: null,
    options: choices.map(({ label, description }) => ({ label, description })),
    multi_select: false,
    custom_option_index: custom,
  }, {
    responder: "agy-text-question",
    menuLabels: choices.map((choice) => choice.label),
    selectedIndex: 0,
    checkedOptionIndices: [],
    customMenuIndex: custom,
    rejectWithEscapeIndex: null,
    optionSteps: choices.map((choice) => [{ text: choice.answer }, ...keySteps([KEY.enter])]),
    ...(custom === null ? {} : { customSteps: (text: string) => [{ text: typed(text) }, ...keySteps([KEY.enter])] }),
  });
  // the same block read from the screen or from the ledger is one card: its id is its words, however a pane wraps them
  return { ...parsed, id: createHash("sha256").update(`agy-text-question\0${source.replace(/\s+/gu, "")}`).digest("hex").slice(0, 12) };
}

/**
 * The rows of the block that ends the screen, its `[QUESTION]` row first when the screen still shows it: under its
 * `[/QUESTION]` only the empty composer and the status row at rest. Null when the screen ends otherwise (a turn under way,
 * words in the composer, the block answered and more said under it).
 */
export function agyTextQuestionTail(screen: string): { rows: string[]; opened: boolean; width: number } | null {
  const lines = screen.replace(ANSI_RE, "").split(/\r?\n/);
  let at = lines.length - 1;
  const skipBlank = (): void => { while (at >= 0 && !cleanLine(lines[at]!)) at -= 1; };
  skipBlank();
  const footer = lines[at] ?? "";
  const atRest = BARE_AT_REST_RE.test(footer)
    || (AT_REST_RE.test(footer) && startScreenMetadata("agy-transcript", footer).model !== null);
  if (!atRest) return null;
  at -= 1;
  if (!SOLID_RULE_RE.test(cleanLine(lines[at] ?? ""))) return null;
  at -= 1;
  if (!COMPOSER_RE.test(cleanLine(lines[at] ?? ""))) return null;
  at -= 1;
  if (!SOLID_RULE_RE.test(cleanLine(lines[at] ?? ""))) return null;
  at -= 1;
  skipBlank();
  if (cleanLine(lines[at] ?? "") !== CLOSE) return null;
  const end = at;
  for (at = end - 1; at >= 0; at -= 1) {
    const row = cleanLine(lines[at]!);
    if (OPEN_RE.test(row)) return { rows: lines.slice(at, end).map(cleanLine), opened: true, width: screenWidth(lines) };
    // a rule or a message above is outside the reply: its first rows are off the screen
    if (row === CLOSE || SOLID_RULE_RE.test(row) || /^>\s/u.test(row)) break;
  }
  return { rows: lines.slice(at + 1, end).map(cleanLine), opened: false, width: screenWidth(lines) };
}

/** The block's rows as the model wrote it at the end of its reply, its `[QUESTION]` row first; null when the reply ends otherwise. */
function replyBlock(reply: string): string[] | null {
  const lines = reply.replace(/\s+$/u, "").split(/\r?\n/);
  if (lines.at(-1)?.trim() !== CLOSE) return null;
  const open = findLastIndex(lines, (line) => OPEN_RE.test(line.trim()));
  if (open < 0 || lines.slice(open + 1, -1).some((line) => line.trim() === CLOSE)) return null;
  return lines.slice(open, -1).map((line) => line.trim());
}

/** The question on a screen that shows its block whole at its end. */
export function parseAgyTextQuestion(screen: string): ParsedPrompt | null {
  const tail = agyTextQuestionTail(screen);
  return tail?.opened ? agyTextQuestion(tail.rows, tail.width, tail.rows.join("\n")) : null;
}

/**
 * The question of the reply the ledger holds last (`reply`, its text), while the screen ends with that block: the screen's
 * rows of it, however many a narrow pane or its scrollback leaves, or all of them where its choices have no mark, are the
 * end of its words. A reply answered since, or
 * another one, is not on the screen's end, and no card comes of it.
 */
export function agyTextQuestionFromReply(screen: string, reply: string): ParsedPrompt | null {
  const tail = agyTextQuestionTail(screen);
  const block = replyBlock(reply);
  if (!tail || !block) return null;
  const words = (rows: readonly string[]): string => rows.join("").replace(/\s+/gu, "");
  if (!words(block).endsWith(words(tail.rows))) return null;
  return agyTextQuestion(block, 0, block.join("\n"));
}

export const readers: readonly DialogReader[] = [{
  id: "agy-text-question",
  agents: ["agy"],
  priority: 10,
  reread: "none",
  list: "none",
  parse(screen) {
    return parseAgyTextQuestion(screen);
  },
}];
