// Probe for #127: feeds real Antigravity 1.6.1 screens (recorded in an isolated tmux, not herdr) to Ovis's agy readers.
import { readFileSync } from "node:fs";
import { answerKeys, parseInteractivePrompt, waitingKindOf } from "../../server/prompt.ts";
import { parsedByPublicPrompt } from "../../server/dialogs/shared.ts";

const dir = "/tmp/claude-1000/-home-mineru-Documents-Github-ovis/8e9e8e78-faea-4f31-b027-775e82f1d555/scratchpad";
for (const name of ["agy-1.6.1-text-question.txt", "agy-1.6.1-text-question-narrow.txt"]) {
  const screen = readFileSync(`${dir}/${name}`, "utf8");
  const prompt = parseInteractivePrompt("agy", screen);
  console.log(`## ${name}`);
  if (!prompt) { console.log("prompt: null\nwaiting kind: (no card)\n"); continue; }
  console.log(`responder: ${parsedByPublicPrompt.get(prompt)?.responder}`);
  console.log(`kind: ${prompt.kind}\ntitle: ${prompt.title}\nquestion: ${prompt.question}`);
  prompt.options.forEach((option, index) => console.log(`option ${index}: ${option.label} | ${option.description}`));
  console.log(`custom_option_index: ${prompt.custom_option_index}`);
  console.log(`waiting kind: ${waitingKindOf(prompt)}`);
  console.log(`answer option 0: ${JSON.stringify(answerKeys(prompt, { option_index: 0 }))}`);
  console.log(`answer custom: ${JSON.stringify(answerKeys(prompt, { custom_text: "둘 다 해 주세요" }))}\n`);
}
