import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Browser, Page } from "playwright-core";
import { appContext, installClock } from "./app-context.ts";
import { withDemoBrowser } from "./demo-browser.ts";
import { openLens } from "./header-lens.ts";
import { openSettingsPage } from "./settings-page.ts";

const evidence = process.env.UI_EVIDENCE_DIR;
const patch = `(() => {
  const fetchDemo = window.fetch.bind(window), EventSourceDemo = window.EventSource;
  const json = (value) => new Response(JSON.stringify(value), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
  const PCS = [["local", "local", "Laptop"], ["work", "ssh", "Work PC"], ["lab", "hc", "Lab"], ["old", "ssh", "Old PC"]];
  let last = null;
  const roster = (original) => PCS.map(([id, kind, name]) => {
    const machine = structuredClone(original.find((item) => item.id === "local"));
    machine.id = id; machine.kind = kind; machine.name = name; machine.state = "connected";
    return machine;
  });
  const gib = 1024 ** 3;
  const loaded = () => ({ sampled_at: Date.now(), platform: "linux", uptime_s: 12 * 86400 + 4 * 3600, cpu_count: 16, cpu_percent: 93,
    memory: { used: 57 * gib, total: 64 * gib, percent: 89 }, load: [14.2, 12.8, 11.9],
    disks: [{ path: "/", used: 433 * gib, total: 466 * gib, percent: 93 }, { path: "/home/dev", used: 1.1 * 1024 * gib, total: 1.8 * 1024 * gib, percent: 61 }] });
  window.__systemAsks = { local: 0, work: 0, lab: 0, old: 0 };
  window.EventSource = class extends EventTarget {
    constructor(url, options) {
      super(); this.inner = new EventSourceDemo(url, options); this.readyState = 1;
      this.inner.onmessage = (event) => {
        const message = JSON.parse(event.data);
        if (message.type === "machines") { last = message.machines; message.machines = roster(last); }
        this.onmessage?.(new MessageEvent("message", { data: JSON.stringify(message) }));
      };
      this.inner.onerror = (event) => this.onerror?.(event);
      this.inner.onopen = (event) => this.onopen?.(event);
    }
    close() { this.inner.close(); this.readyState = 2; }
  };
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, location.href);
    if (url.pathname === "/api/machines") { const value = await (await fetchDemo(input, init)).json(); last = value.machines; return json({ ...value, machines: roster(last) }); }
    const match = url.pathname.match(/^\\/api\\/machines\\/([^/]+)(\\/.*)$/);
    const machine = match ? decodeURIComponent(match[1]) : "local";
    const path = match ? "/api" + match[2] : url.pathname;
    if (path === "/api/system") {
      window.__systemAsks[machine] += 1;
      if (window.__systemDown) return new Response("busy", { status: 503 });
      if (machine === "work") return json(loaded());
      if (machine === "old") return new Response("not found", { status: 404 });
    }
    if (match && path === "/api/session" && last) return json({ snapshot: roster(last).find((item) => item.id === machine).snapshot });
    if (match) return fetchDemo(path + url.search, init);
    return fetchDemo(input, init);
  };
})();`;

let origin = "";
const group = (page: Page, name: string) => page.locator(`section.machine-group[aria-label="PC ${name}"]`);
const still = (page: Page): Promise<unknown> => page.waitForFunction(() => document.getAnimations().every((animation) => animation.playState !== "running" || animation.effect?.getComputedTiming().iterations === Infinity));
const asks = (page: Page): Promise<Record<"local" | "work" | "lab" | "old", number>> => page.evaluate(() => (window as unknown as { __systemAsks: Record<"local" | "work" | "lab" | "old", number> }).__systemAsks);
const total = async (page: Page): Promise<number> => { const n = await asks(page); return n.local + n.work + n.lab + n.old; };

async function open(browser: Browser, width: number, theme: "dark" | "light" = "dark", sidebarWidth: number | null = null): Promise<{ page: Page; errors: string[]; phone: boolean; close: () => Promise<void> }> {
  const phone = width <= 480;
  const context = await appContext(browser, { viewport: { width, height: phone ? 844 : 900 }, hasTouch: phone, isMobile: phone });
  await context.addInitScript(([theme, sidebarWidth]) => {
    if (localStorage.getItem("ovis:settings") === null) localStorage.setItem("ovis:settings", JSON.stringify({ language: "en", theme }));
    if (sidebarWidth !== null) localStorage.setItem("ovis:sidebar-width", String(sidebarWidth));
  }, [theme, sidebarWidth] as const);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await installClock(page);
  await page.goto(`${origin}/`);
  await page.locator(".conn-live").waitFor({ state: "attached" });
  return { page, errors, phone, close: () => context.close() };
}

async function showSidebar(page: Page, phone: boolean, shown: boolean): Promise<void> {
  if (phone && !shown) {
    if (await page.locator("#workspace-drawer.is-open").count() > 0) await page.mouse.click(page.viewportSize()!.width - 8, page.viewportSize()!.height / 2);
  } else {
    const toggle = page.getByRole("button", { name: phone ? "Open workspace list" : shown ? "Show workspace list" : "Hide workspace list", exact: true });
    if (await toggle.count() > 0) await toggle.click();
  }
  if (shown) await group(page, "Laptop").waitFor();
  await still(page);
}

async function noSidebarLoad(page: Page, label: string): Promise<void> {
  const shown = await page.evaluate(() => [...document.querySelectorAll("aside.sidebar *")]
    .filter((el) => /\b(CPU|Memory|Disk)\b/.test([...el.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent).join("")) && el.getClientRects().length > 0)
    .map((el) => el.outerHTML.slice(0, 120)));
  assert.deepEqual(shown, [], `${label}: no PC load in the sidebar`);
  assert.equal(await page.locator(".machine-stats").count(), 0, `${label}: no per-PC load line`);
}
async function noLoadAnywhere(page: Page, label: string): Promise<void> {
  await noSidebarLoad(page, label);
  assert.equal(await page.locator(".status-bar-load").count(), 0, `${label}: no load in the status bar`);
  assert.equal(await page.locator(".header-load").count(), 0, `${label}: no load under the header`);
  assert.doesNotMatch(await page.evaluate(() => document.body.innerText), /CPU \d+%/, `${label}: no load on the page`);
}
const FULL_LINE = "CPU 93% · Memory 89% · Disk 93%";
const headerHeight = (page: Page): Promise<number> => page.locator(".app-header").evaluate((node) => node.getBoundingClientRect().height);
async function pickPhonePane(page: Page, machine: string, name: string): Promise<void> {
  await showSidebar(page, true, true);
  // the Agents list is folded in a phone's drawer: the PC's own workspace row opens its pane
  await group(page, name).getByText("changelog", { exact: true }).click();
  await page.locator(`.pane-slot[data-machine="${machine}"]`).waitFor();
  await showSidebar(page, true, false);
  await still(page);
}
/** The line is whole, inside the header and above everything the pane draws, and the page does not scroll sideways. */
async function phoneLineFits(page: Page, label: string): Promise<void> {
  const seen = await page.evaluate(() => {
    const line = document.querySelector<HTMLElement>(".app-header > .header-load")!;
    const box = line.getBoundingClientRect();
    return { clipped: line.scrollWidth - line.clientWidth, top: box.top, bottom: box.bottom, height: box.height,
      header: line.parentElement!.getBoundingClientRect().bottom, meta: document.querySelector(".header-meta")!.getBoundingClientRect().bottom,
      sideways: document.documentElement.scrollWidth - innerWidth, hit: line.contains(document.elementFromPoint(box.left + 40, box.top + box.height / 2)) };
  });
  assert.ok(seen.clipped <= 0 && seen.sideways <= 0, `${label}: nothing overflows (${JSON.stringify(seen)})`);
  assert.equal(seen.height, 26, `${label}: the line is 26px high`);
  assert.ok(seen.bottom <= seen.header && seen.top >= seen.meta - 0.5, `${label}: the line is the header's last line (${JSON.stringify(seen)})`);
  assert.ok(seen.hit, `${label}: nothing covers the line`);
}
async function setPcLoad(page: Page, on: boolean): Promise<void> {
  await page.locator(".sidebar-footer-settings").click();
  await openSettingsPage(page, "PCs & devices");
  const toggle = page.locator(".settings-dialog").getByRole("switch", { name: "Show PC load", exact: true });
  assert.equal(await toggle.getAttribute("aria-checked"), String(!on));
  await toggle.click();
  await page.waitForFunction((want) => document.querySelector('[role="switch"][aria-label="Show PC load"]')?.getAttribute("aria-checked") === want, String(on));
  await page.keyboard.press("Escape");
  await page.locator(".settings-dialog").waitFor({ state: "detached" });
}

await withDemoBrowser({ tempPrefix: "ovis-pc-load-demo-", prefix: "/", afterTransport: '<script src="./pc-load.js"></script>' }, async ({ app, browser, origin: served }) => {
  writeFileSync(join(app, "pc-load.js"), patch);
  origin = served;
  for (const width of [390, 1280]) {
    const { page, errors, phone, close } = await open(browser, width);
    try {
      const label = `${width}px`;
      await showSidebar(page, phone, true);
      await page.locator(phone ? ".app-header > .header-load" : ".status-bar .status-bar-load").waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem("ovis:pc-load")), null, `${label}: nothing chosen yet`);

      await setPcLoad(page, false);
      assert.equal(await page.evaluate(() => localStorage.getItem("ovis:pc-load")), "false");
      const asked = await total(page);
      await page.clock.runFor(10_000);
      await showSidebar(page, phone, true);
      await noLoadAnywhere(page, `${label} off`);
      assert.equal(await total(page), asked, `${label}: off, no PC is asked`);

      await showSidebar(page, phone, true);
      await setPcLoad(page, true);
      assert.equal(await page.evaluate(() => localStorage.getItem("ovis:pc-load")), "true");
      assert.equal(await page.evaluate(() => "pcLoad" in JSON.parse(localStorage.getItem("ovis:settings") ?? "{}")), false, "not in ovis:settings");
      if (phone) {
        await showSidebar(page, phone, false);
        const load = page.locator(".app-header > .header-load");
        await load.waitFor();
        assert.equal(await page.locator(".status-bar").count(), 0, `${label}: no status bar on a phone`);
        await pickPhonePane(page, "work", "Work PC");
        await page.waitForFunction((line) => document.querySelector(".header-load")?.textContent === line, FULL_LINE);
        const withLoad = await headerHeight(page);
        for (const [at, height] of [[390, 844], [320, 640]] as const) {
          await page.setViewportSize({ width: at, height });
          for (const lens of ["chat", "terminal"] as const) {
            await openLens(page, lens);
            await still(page);
            await phoneLineFits(page, `${at}px ${lens}`);
            if (evidence) await page.screenshot({ path: join(evidence, `pc-load-${at}-${lens}.png`) });
          }
        }
        await page.setViewportSize({ width: 390, height: 844 });
        await pickPhonePane(page, "local", "Laptop");
        await page.evaluate(() => { Reflect.set(window, "__systemDown", true); });
        await pickPhonePane(page, "work", "Work PC");
        assert.equal(await page.locator(".header-load").textContent(), FULL_LINE, `${label}: coming back to a PC shows what it last said`);
        await page.clock.runFor(75_000);
        await page.waitForFunction(() => document.querySelector(".header-load")?.textContent === "");
        assert.equal(await headerHeight(page), withLoad, `${label}: figures over a minute old go, the line's room stays`);
        await page.evaluate(() => { Reflect.set(window, "__systemDown", false); });
        await page.clock.runFor(6_000);
        await page.waitForFunction((line) => document.querySelector(".header-load")?.textContent === line, FULL_LINE);
        for (const [machine, name] of [["lab", "Lab"], ["old", "Old PC"]] as const) {
          await pickPhonePane(page, machine, name);
          await page.clock.runFor(10_000);
          await noLoadAnywhere(page, `${label} ${machine}`);
          assert.equal(await headerHeight(page), withLoad - 26, `${label} ${machine}: no gap where the line would be`);
        }
        const asked = await asks(page);
        assert.equal(asked.lab, 0, `${label}: a herdr-core machine is never asked`);
        assert.equal(asked.old, 1, `${label}: a PC that cannot say is asked once`);
      } else {
        const load = page.locator(".status-bar .status-bar-load");
        await load.waitFor();
        assert.match(await load.textContent() ?? "", /^CPU \d+%/, `${label}: the status bar names the CPU load`);
        await page.locator('.agent-item[data-machine="work"]').first().click();
        await page.waitForFunction(() => document.querySelector(".status-bar .status-bar-load")?.textContent === "CPU 93% · Memory 89% · Disk 93%");
        if (evidence) { await still(page); await page.screenshot({ path: join(evidence, "pc-load-1280-on-status-bar.png") }); }
        await noSidebarLoad(page, `${label} on, the load in the status bar`);
        await page.locator('.agent-item[data-machine="lab"]').first().click();
        await page.waitForFunction(() => document.querySelector(".status-bar .machine-context-name")?.textContent === "Lab");
        await page.clock.runFor(10_000);
        assert.equal(await load.count(), 0, `${label}: a herdr-core machine shows no load`);
        assert.equal((await asks(page)).lab, 0, `${label}: and is never asked for it`);
        await page.locator('.agent-item[data-machine="work"]').first().click();
        await page.waitForFunction(() => document.querySelector(".status-bar .status-bar-load")?.textContent === "CPU 93% · Memory 89% · Disk 93%");
      }

      assert.deepEqual(errors, []);
      console.log(`PASS ${label}: on by default; off, none anywhere and no PC asked, kept in its own key; on again, ${phone ? "the selected PC's load under the header at 390px and 320px, none and no gap for a PC that cannot say" : "the selected PC's load in the status bar (none for the herdr-core machine) and none in the sidebar"}`);
    } finally { await close(); }
  }
});
