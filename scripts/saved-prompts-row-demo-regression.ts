/** Saved prompt rows (#125) over the demo at 1280x800 and 390x844: a long title keeps the handle, card, Edit and Delete on one row. */
import assert from "node:assert/strict";
import { join } from "node:path";
import type { Page } from "playwright-core";
import panes from "../site/demo/fixtures/panes.json";
import { withDemoBrowser } from "./demo-browser.ts";

const PROMPTS = [
  { title: "Review the staged diff and list every risky change before the release goes out to all of the machines", prompt: "Read the staged diff, list the risky changes by file, and say which tests cover each of them. ".repeat(4).trim() },
  { title: `unbroken-${"identifier".repeat(20)}`, prompt: `/home/user/${"a-long-folder-name/".repeat(20)}` },
  { title: "Short", prompt: "Run the tests." },
];

const dialog = (page: Page) => page.locator(".saved-prompts-dialog");

async function save(page: Page, title: string, prompt: string): Promise<void> {
  await dialog(page).getByLabel("Title", { exact: true }).fill(title);
  await dialog(page).getByRole("textbox", { name: "Prompt", exact: true }).fill(prompt);
  await dialog(page).getByRole("button", { name: "Save prompt" }).click();
  await dialog(page).locator(".saved-prompt-use").first().waitFor();
}

const measure = (page: Page) => page.evaluate(() => {
  const box = (element: Element) => {
    const { left, top, right, bottom } = element.getBoundingClientRect();
    return { left, top, right, bottom };
  };
  return {
    rows: [...document.querySelectorAll(".saved-prompt")].map((row) => ({
      row: box(row),
      controls: [...row.querySelectorAll(":scope > button")].map(box),
    })),
    scrolls: [document.documentElement, ...document.querySelectorAll(".saved-prompts-dialog, .saved-prompts-dialog .modal-body, .saved-prompts-list")]
      .filter((element) => element.scrollWidth > element.clientWidth).map((element) => element.className || element.tagName),
  };
});

await withDemoBrowser({ tempPrefix: "saved-prompts-row-" }, async ({ newContext, baseUrl, evidence }) => {
  const failed: string[] = [];
  for (const [name, options] of [
    ["desktop", { viewport: { width: 1280, height: 800 } }],
    ["phone", { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }],
  ] as const) {
    const context = await newContext(options);
    try {
      await context.addInitScript((pane) => {
        localStorage.setItem("ovis:settings", JSON.stringify({ language: "en", theme: "light", alertsOn: false }));
        localStorage.setItem(`ovis:view:${pane}`, "terminal");
      }, panes.api);
      const page = await context.newPage();
      page.setDefaultTimeout(10_000);
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(`${baseUrl}?pane=${encodeURIComponent(panes.api)}&view=terminal`);
      await page.locator(".pane-frame.is-current .saved-prompts-fab").click();
      for (const { title, prompt } of PROMPTS) {
        await dialog(page).getByRole("button", { name: "New prompt" }).click();
        await save(page, title, prompt);
      }
      const { rows, scrolls } = await measure(page);
      console.log(`${name} ${JSON.stringify(rows)}`);
      if (evidence) await page.screenshot({ path: join(evidence, `saved-prompts-row-${name}.png`), animations: "disabled" });

      assert.equal(rows.length, PROMPTS.length);
      try {
        for (const { row, controls } of rows) {
          assert.equal(controls.length, 4, "handle, card, Edit and Delete");
          const card = controls[1]!;
          assert.ok(row.bottom - row.top <= card.bottom - card.top + 0.5, `row ${JSON.stringify(row)} taller than its card ${JSON.stringify(card)}`);
          for (const [index, control] of controls.entries()) {
            assert.ok(control.top >= card.top - 0.5 && control.bottom <= card.bottom + 0.5, `control ${index} off the card's row`);
            assert.ok(control.left >= (controls[index - 1]?.right ?? row.left) - 0.5 && control.right <= row.right + 0.5, `control ${index} overlaps or leaves the row`);
          }
        }
        assert.deepEqual(scrolls, [], "no horizontal scrolling");
        assert.deepEqual(errors, []);
      } catch (error) {
        failed.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    } finally {
      await context.close();
    }
  }
  assert.deepEqual(failed, []);
});

console.log("saved prompts row: one row at desktop and phone width");
