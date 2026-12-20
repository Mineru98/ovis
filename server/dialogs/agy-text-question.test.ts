import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { answerKeys, parseInteractivePrompt, waitingKindOf } from "../prompt.ts";
import { startScreenMetadata } from "../start-screen.ts";
import { parsedByPublicPrompt, publicPrompt } from "./shared.ts";
import { agyTextQuestionFromReply, agyTextQuestionTail } from "./agy-text-question.ts";

// Antigravity 1.6.1 asked to print the block and end its turn, at 120 and 48 columns; clipped: 48 columns and 12 rows;
// answered: `1` typed and sent in its composer, its reply under the block
const fixture = (name: string) => readFileSync(new URL(`../fixtures/agy-1.6.1-text-question${name}.txt`, import.meta.url), "utf8");
const wide = fixture(""), narrow = fixture("-narrow"), clipped = fixture("-clipped"), answered = fixture("-answered");
const customAgentMode = fixture("-custom-agent-mode"), customAgent = fixture("-custom-agent");
const narrow47 = fixture("-narrow-47"), narrow69 = fixture("-narrow-69");
/** the block as Antigravity 1.6.1's ledger holds the reply (PLANNER_RESPONSE content) */
const reply = [
  "[QUESTION] issue-create 성숙도 게이트",
  "저장소를 확인했습니다.",
  "GitHub 이슈를 먼저 등록하고 진행할까요?",
  "1. 이슈를 먼저 등록하고 진행 (권장) — 작업을 나누어 등록한 뒤 착수합니다.",
  "2. 이슈 등록 없이 바로 진행 — 현재 브랜치에서 바로 구현합니다.",
  "Other: 번호 대신 원하는 답을 문장으로 입력",
  "[/QUESTION]",
].join("\n");
const rest = "\n────────────────────\n>\n────────────────────\n? for shortcuts      auto · Gemini Neon · medium\n";
const screenOf = (block: string) => `▸ Thought for 2s\n\n${block.split("\n").map((row) => `  ${row}`).join("\n")}\n${rest}`;

test("reads the [QUESTION] block that ends Antigravity's turn as a question card", () => {
  const prompt = parseInteractivePrompt("agy", wide)!;
  expect(parsedByPublicPrompt.get(prompt)?.responder).toBe("agy-text-question");
  expect(prompt).toMatchObject({ kind: "question", title: "issue-create 성숙도 게이트", question: "저장소를 확인했습니다.\nGitHub 이슈를 먼저 등록하고 진행할까요?", multi_select: false, custom_option_index: 2 });
  expect(prompt.options).toEqual([
    { label: "이슈를 먼저 등록하고 진행 (권장)", description: "작업을 나누어 등록한 뒤 착수합니다." },
    { label: "이슈 등록 없이 바로 진행", description: "현재 브랜치에서 바로 구현합니다." },
  ]);
  expect(waitingKindOf(prompt)).toBe("question");
});

test("answers in the composer: the choice's number or the typed words, then Enter", () => {
  const prompt = parseInteractivePrompt("agy", wide)!;
  expect(answerKeys(prompt, { option_index: 1 })).toEqual([{ text: "2" }, { keys: ["enter"] }]);
  // a line break would send the composer's message early: the answer goes as one line
  expect(answerKeys(prompt, { custom_text: " 둘 다\n해 주세요 " })).toEqual([{ text: "둘 다 해 주세요" }, { keys: ["enter"] }]);
  expect(() => answerKeys(prompt, { custom_text: "a\u001b[Bb" })).toThrow("Custom text contains unsupported control characters.");
});

test("reads a narrow pane's wrapped choices as the same card", () => {
  const prompt = parseInteractivePrompt("agy", narrow)!;
  expect(prompt.options).toEqual(parseInteractivePrompt("agy", wide)!.options);
  expect(prompt.id).toBe(parseInteractivePrompt("agy", wide)!.id);
});

test("reads a block whose first rows are off the screen from the ledger's reply, as the same card", () => {
  expect(parseInteractivePrompt("agy", clipped)).toBeNull();
  expect(agyTextQuestionTail(clipped)?.opened).toBe(false);
  const card = publicPrompt(agyTextQuestionFromReply(clipped, reply)!);
  expect(card.options).toEqual(parseInteractivePrompt("agy", wide)!.options);
  expect(card.id).toBe(parseInteractivePrompt("agy", wide)!.id);
  // another reply, or one that says more after its block, is not what the screen ends with
  expect(agyTextQuestionFromReply(clipped, reply.replace("2. 이슈 등록 없이", "2. 다른 답"))).toBeNull();
  expect(agyTextQuestionFromReply(clipped, `${reply}\n추가 설명`)).toBeNull();
});

test("reads the [QUESTION] card when a custom agent is named in Antigravity's status row", () => {
  const expected = parseInteractivePrompt("agy", wide)!;
  for (const screen of [customAgentMode, customAgent]) {
    const fromScreen = parseInteractivePrompt("agy", screen)!;
    expect(parsedByPublicPrompt.get(fromScreen)?.responder).toBe("agy-text-question");
    expect(fromScreen.options).toEqual(expected.options);
    expect(fromScreen.id).toBe(expected.id);
    const fromLedger = publicPrompt(agyTextQuestionFromReply(screen, reply)!);
    expect(fromLedger.options).toEqual(expected.options);
    expect(fromLedger.id).toBe(expected.id);
    const footer = screen.trimEnd().split("\n").at(-1)!;
    const clippedCustom = clipped.replace(/^\? for shortcuts.*$/mu, footer);
    expect(parseInteractivePrompt("agy", clippedCustom)).toBeNull();
    const fromClippedLedger = publicPrompt(agyTextQuestionFromReply(clippedCustom, reply)!);
    expect(fromClippedLedger.options).toEqual(expected.options);
    expect(fromClippedLedger.id).toBe(expected.id);
  }
});

test("reads the [QUESTION] card on narrow panes where Antigravity cuts its status row to a bare '? for shortcuts'", () => {
  const expected = parseInteractivePrompt("agy", wide)!;
  for (const screen of [narrow47, narrow69]) {
    expect(startScreenMetadata("agy-transcript", screen)).toEqual({ model: null, reasoning_effort: null });
    const fromScreen = parseInteractivePrompt("agy", screen)!;
    expect(parsedByPublicPrompt.get(fromScreen)?.responder).toBe("agy-text-question");
    expect(fromScreen.options).toEqual(expected.options);
    expect(fromScreen.id).toBe(expected.id);
    const fromLedger = publicPrompt(agyTextQuestionFromReply(screen, reply)!);
    expect(fromLedger.options).toEqual(expected.options);
    expect(fromLedger.id).toBe(expected.id);
  }
  const clippedBare = clipped.replace(/^\? for shortcuts.*$/mu, "? for shortcuts");
  expect(parseInteractivePrompt("agy", clippedBare)).toBeNull();
  const fromClippedLedger = publicPrompt(agyTextQuestionFromReply(clippedBare, reply)!);
  expect(fromClippedLedger.options).toEqual(expected.options);
  expect(fromClippedLedger.id).toBe(expected.id);
});

test("reads no question once it was answered, the composer holds words, a turn runs or a shell has the pane", () => {
  expect(parseInteractivePrompt("agy", answered)).toBeNull();
  expect(agyTextQuestionTail(answered)).toBeNull();
  expect(agyTextQuestionFromReply(answered, reply)).toBeNull();
  expect(parseInteractivePrompt("agy", answered.replace(/^\? for shortcuts.*$/mu, "? for shortcuts"))).toBeNull();
  expect(parseInteractivePrompt("agy", wide.replace(/^>\s*$/mu, "> 1"))).toBeNull();
  expect(parseInteractivePrompt("agy", narrow47.replace(/^>\s*$/mu, "> 1"))).toBeNull();
  expect(parseInteractivePrompt("agy", wide.replace("? for shortcuts", "esc to cancel  "))).toBeNull();
  expect(parseInteractivePrompt("agy", narrow47.replace("? for shortcuts", "esc to cancel"))).toBeNull();
  expect(parseInteractivePrompt("agy", narrow47.replace("? for shortcuts", "? for shortcuts   not a model"))).toBeNull();
  expect(parseInteractivePrompt("agy", `${wide.trimEnd()}\nuser@host:~$ \n`)).toBeNull();
  // the block quoted in the user's own message above is no reply of Antigravity's
  expect(parseInteractivePrompt("agy", `> ${reply.replaceAll("\n", " / ")}\n${rest}`)).toBeNull();
});

test("reads unnumbered choices, by bullet or under the question, and answers them by their words", () => {
  const bullets = parseInteractivePrompt("agy", screenOf("[QUESTION] Runner\nWhich test runner?\n- Bun test (Recommended) - fast\n- Vitest\n[/QUESTION]"))!;
  expect(bullets.options).toEqual([{ label: "Bun test (Recommended)", description: "fast" }, { label: "Vitest", description: null }]);
  expect(bullets.custom_option_index).toBeNull();
  expect(answerKeys(bullets, { option_index: 0 })).toEqual([{ text: "Bun test (Recommended)" }, { keys: ["enter"] }]);
  expect(() => answerKeys(bullets, { custom_text: "Jest" })).toThrow("This prompt does not accept a custom answer.");

  // choices with no mark are the ledger's: a row the screen wrapped would read as a choice of its own
  const block = "[QUESTION]\nShip it now?\nYes\nNo — wait for review\nOther: type an answer\n[/QUESTION]";
  expect(parseInteractivePrompt("agy", screenOf(block))).toBeNull();
  const plain = publicPrompt(agyTextQuestionFromReply(screenOf(block), block)!);
  expect(plain).toMatchObject({ title: "Question", question: "Ship it now?", custom_option_index: 2 });
  expect(plain.options).toEqual([{ label: "Yes", description: null }, { label: "No", description: "wait for review" }]);
  expect(answerKeys(plain, { option_index: 1 })).toEqual([{ text: "No" }, { keys: ["enter"] }]);
  const wrapped = "[QUESTION]\nShip it?\nYes, ship it to production right away\nNo\n[/QUESTION]";
  const narrowScreen = screenOf(wrapped.replace("right away", "right\naway"));
  expect(parseInteractivePrompt("agy", narrowScreen)).toBeNull();
  expect(agyTextQuestionFromReply(narrowScreen, wrapped)!.options.map((option) => option.label)).toEqual(["Yes, ship it to production right away", "No"]);
});

test("reads no card from a block it cannot tell the choices of", () => {
  // numbers out of order, no question above the choices, nothing asked over unmarked rows
  expect(parseInteractivePrompt("agy", screenOf("[QUESTION] T\nPick one?\n1. A\n3. B\n[/QUESTION]"))).toBeNull();
  expect(parseInteractivePrompt("agy", screenOf("[QUESTION] T\n1. A\n2. B\n[/QUESTION]"))).toBeNull();
  expect(parseInteractivePrompt("agy", screenOf("[QUESTION] T\nA note\nA\nB\n[/QUESTION]"))).toBeNull();
});
