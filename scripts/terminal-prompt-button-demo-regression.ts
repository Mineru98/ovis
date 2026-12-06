/**
 * The terminal lens's Saved prompts button (#20) on the real client over the demo, on a phone (390x844, touch) and a
 * desktop (1280x800, mouse): drawn at the grid's top right corner in the terminal lens only, never on a view-only
 * device; a tap opens the saved prompts and a pick is never sent (a phone puts it into the input line, a desktop
 * copies it and says so); held, it is dragged over the grid with no click, menu, selection or page scroll, and stays
 * where it was left after a reload and inside the grid after a resize.
 * Everything stays in this disposable, loopback-only app; no herdr session is opened.
 */
import assert from "node:assert/strict";
import { join } from "node:path";
import type { BrowserContext, Page } from "playwright-core";
import panes from "../site/demo/fixtures/panes.json";
import { withDemoBrowser, type DemoBrowserSession } from "./demo-browser.ts";
import { openLens } from "./header-lens.ts";

const PROMPT = "Review the staged diff and list risky changes.";

declare global { interface Window { promptButtonTest: { sent: { type: string }[]; menus: number } } }

const HOOK = `<script>(() => {
  const test = window.promptButtonTest = { sent: [], menus: 0 };
  const DemoSocket = window.WebSocket;
  const Socket = function (...args) {
    const socket = new DemoSocket(...args);
    const send = socket.send.bind(socket);
    socket.send = (raw) => { try { test.sent.push(JSON.parse(raw)); } catch {} send(raw); };
    return socket;
  };
  Socket.prototype = DemoSocket.prototype;
  Object.setPrototypeOf(Socket, DemoSocket);
  for (const name of ["CONNECTING", "OPEN", "CLOSING", "CLOSED"]) Object.defineProperty(Socket, name, { value: DemoSocket[name] });
  window.WebSocket = Socket;
  // after the app's own handlers: a menu nobody refused would have opened
  window.addEventListener("contextmenu", (event) => { if (!event.defaultPrevented) test.menus += 1; });
})();</script>`;

const fab = (page: Page) => page.locator(".pane-frame.is-current .saved-prompts-fab");
const room = (page: Page) => page.locator(".pane-frame.is-current .saved-prompts-fab-room");
const grid = (page: Page) => page.locator(".pane-frame.is-current .terminal-viewport-tools");
const dialog = (page: Page) => page.locator(".saved-prompts-dialog");
const typed = (page: Page) => page.evaluate(() => window.promptButtonTest.sent.filter((frame) => ["insert", "input", "submit", "keys"].includes(frame.type)).length);
const settled = (page: Page) => page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
const box = async (page: Page, locator: ReturnType<typeof fab>) => {
  const found = await locator.boundingBox();
  assert.ok(found, "drawn");
  return found;
};

async function shot(page: Page, evidence: string | null, name: string): Promise<void> {
  if (!evidence) return;
  await settled(page);
  await page.screenshot({ path: join(evidence, `terminal-prompt-button-${name}.png`), animations: "disabled" });
}

async function open(session: DemoBrowserSession, phone: boolean): Promise<{ context: BrowserContext; page: Page; errors: string[] }> {
  const { newContext } = session;
  const context = await newContext(phone
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin: session.origin });
  await context.addInitScript((pane) => {
    if (localStorage.getItem("ovis:settings") === null) localStorage.setItem("ovis:settings", JSON.stringify({ language: "en", alertsOn: false }));
    localStorage.setItem(`ovis:view:${pane}`, "terminal");
  }, panes.api);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`${session.baseUrl}?pane=${encodeURIComponent(panes.api)}&view=terminal`);
  await page.locator(".conn-live").waitFor({ state: "attached" });
  await fab(page).waitFor();
  return { context, page, errors };
}

/** the button inside the grid, the room it moves in inside the grid's layer */
async function inside(page: Page): Promise<void> {
  const button = await box(page, fab(page));
  const layer = await box(page, grid(page));
  assert.ok(button.x >= layer.x - 0.5 && button.y >= layer.y - 0.5, `button ${JSON.stringify(button)} left of or over the grid ${JSON.stringify(layer)}`);
  assert.ok(button.x + button.width <= layer.x + layer.width + 0.5 && button.y + button.height <= layer.y + layer.height + 0.5, `button ${JSON.stringify(button)} past the grid ${JSON.stringify(layer)}`);
}

async function topRight(page: Page): Promise<void> {
  const button = await box(page, fab(page));
  const space = await box(page, room(page));
  assert.ok(Math.abs(button.x + button.width - (space.x + space.width)) < 1, "at the right of the grid");
  assert.ok(Math.abs(button.y - space.y) < 1, "at the top of the grid");
  await inside(page);
}

/** a prompt in the shared list, made through the dialog as a person would */
async function addPrompt(page: Page): Promise<void> {
  await fab(page).click();
  await dialog(page).waitFor();
  await dialog(page).getByRole("button", { name: "New prompt" }).click();
  await dialog(page).getByLabel("Title", { exact: true }).fill("Review the diff");
  await dialog(page).getByRole("textbox", { name: "Prompt", exact: true }).fill(PROMPT);
  await dialog(page).getByRole("button", { name: "Save prompt" }).click();
  await dialog(page).locator(".saved-prompt-use").waitFor();
}

await withDemoBrowser({ tempPrefix: "terminal-prompt-button-", afterTransport: `\n    ${HOOK}` }, async (session) => {
  const { evidence, newContext } = session;

  // desktop: the mouse
  {
    const { context, page, errors } = await open(session, false);
    try {
      await topRight(page);
      const size = await box(page, fab(page));
      assert.equal(Math.round(size.width), Math.round(size.height), "round");
      await shot(page, evidence, "desktop");
      await addPrompt(page);
      await shot(page, evidence, "desktop-dialog");
      await dialog(page).locator(".saved-prompt-use").click();
      await dialog(page).waitFor({ state: "detached" });
      await page.getByText("Prompt copied", { exact: true }).first().waitFor();
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), PROMPT, "copied");
      assert.ok(await page.evaluate(() => !!document.activeElement?.closest(".pane-frame.is-current .pane-terminal")), "the terminal has the focus for the paste");
      assert.equal(await typed(page), 0, "nothing typed or sent");
      assert.equal(await page.evaluate(() => localStorage.getItem("ovis:terminal-input-mode")), null);

      // held, then dragged to the grid's middle with the mouse
      const start = await box(page, fab(page));
      const layer = await box(page, grid(page));
      await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
      await page.mouse.down();
      await page.locator(".saved-prompts-fab[data-moving]").waitFor();
      const target = { x: layer.x + layer.width / 2, y: layer.y + layer.height / 2 };
      await page.mouse.move(target.x, target.y, { steps: 8 });
      await page.mouse.up();
      await settled(page);
      assert.equal(await dialog(page).count(), 0, "a drag is not a click");
      assert.equal(await page.evaluate(() => window.getSelection()?.toString() ?? ""), "", "nothing selected");
      const moved = await box(page, fab(page));
      assert.ok(Math.abs(moved.x + moved.width / 2 - target.x) < 2 && Math.abs(moved.y + moved.height / 2 - target.y) < 2, `left where dropped: ${JSON.stringify(moved)}`);
      await shot(page, evidence, "desktop-moved");

      // a reload keeps it there
      await page.reload();
      await page.locator(".conn-live").waitFor({ state: "attached" });
      await fab(page).waitFor();
      await settled(page);
      const back = await box(page, fab(page));
      assert.ok(Math.abs(back.x - moved.x) < 1 && Math.abs(back.y - moved.y) < 1, `kept after a reload: ${JSON.stringify(back)} vs ${JSON.stringify(moved)}`);

      // dragged to the bottom right corner, then the window narrows and shortens: still over the grid
      await page.mouse.move(back.x + back.width / 2, back.y + back.height / 2);
      await page.mouse.down();
      await page.locator(".saved-prompts-fab[data-moving]").waitFor();
      await page.mouse.move(layer.x + layer.width + 200, layer.y + layer.height + 200, { steps: 8 });
      await page.mouse.up();
      await page.setViewportSize({ width: 900, height: 600 });
      await settled(page);
      await page.waitForFunction(() => {
        const button = document.querySelector(".pane-frame.is-current .saved-prompts-fab")?.getBoundingClientRect();
        const layer = document.querySelector(".pane-frame.is-current .terminal-viewport-tools")?.getBoundingClientRect();
        return !!button && !!layer && button.right <= layer.right + 0.5 && button.bottom <= layer.bottom + 0.5;
      });
      await inside(page);

      // the chat lens has the composer's own button
      await openLens(page, "chat");
      await fab(page).waitFor({ state: "detached" });
      assert.equal(await page.evaluate(() => window.promptButtonTest.menus), 0, "no browser menu");
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }

  // phone: touch
  {
    const { context, page, errors } = await open(session, true);
    try {
      await topRight(page);
      await shot(page, evidence, "phone");
      await addPrompt(page);
      await dialog(page).locator(".saved-prompt-use").tap();
      await dialog(page).waitFor({ state: "detached" });
      await page.waitForFunction((value) => document.querySelector<HTMLTextAreaElement>(".pane-frame.is-current .terminal-input-text")?.value === value, PROMPT);
      assert.equal(await typed(page), 0, "put in the input line, not sent");
      await shot(page, evidence, "phone-line");

      // a long touch, then a drag down and left: the page does not scroll and no menu opens
      const start = await box(page, fab(page));
      const layer = await box(page, grid(page));
      const scroll = await page.evaluate(() => [document.scrollingElement?.scrollTop ?? 0, window.scrollY]);
      const cdp = await context.newCDPSession(page);
      const at = (x: number, y: number) => [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }];
      const from = { x: start.x + start.width / 2, y: start.y + start.height / 2 };
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(from.x, from.y) });
      await page.locator(".saved-prompts-fab[data-moving]").waitFor();
      const target = { x: layer.x + layer.width * 0.3, y: layer.y + layer.height * 0.6 };
      for (let step = 1; step <= 8; step++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(from.x + (target.x - from.x) * step / 8, from.y + (target.y - from.y) * step / 8) });
      }
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await settled(page);
      assert.equal(await dialog(page).count(), 0, "a drag is not a tap");
      assert.deepEqual(await page.evaluate(() => [document.scrollingElement?.scrollTop ?? 0, window.scrollY]), scroll, "the page did not scroll");
      assert.equal(await page.evaluate(() => window.getSelection()?.toString() ?? ""), "", "nothing selected");
      assert.equal(await page.evaluate(() => window.promptButtonTest.menus), 0, "no browser menu");
      const moved = await box(page, fab(page));
      assert.ok(Math.abs(moved.x + moved.width / 2 - target.x) < 2 && Math.abs(moved.y + moved.height / 2 - target.y) < 2, `left where dropped: ${JSON.stringify(moved)}`);
      await inside(page);
      await shot(page, evidence, "phone-moved");

      // turned to landscape and back: still over the grid
      await page.setViewportSize({ width: 844, height: 390 });
      await settled(page);
      await inside(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await settled(page);
      await inside(page);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
    }
  }

  // a view-only device draws no button
  {
    const context = await newContext({ viewport: { width: 1280, height: 800 } });
    try {
      const page = await context.newPage();
      await context.addInitScript((pane) => localStorage.setItem(`ovis:view:${pane}`, "terminal"), panes.api);
      await page.goto(`${session.baseUrl}?pane=${encodeURIComponent(panes.api)}&view=terminal&demo_security=watch`);
      await page.locator(".conn-live").waitFor({ state: "attached" });
      await grid(page).waitFor({ state: "attached" });
      await settled(page);
      assert.equal(await fab(page).count(), 0, "view only");
    } finally {
      await context.close();
    }
  }
  console.log("PASS terminal saved prompts button");
});
