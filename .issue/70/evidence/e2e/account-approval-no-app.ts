/**
 * Issue #70 end to end in a real browser, on isolated fixtures only: temporary state dirs, an in-process Bun relay,
 * the isolated herdr test session (scripts/test-herdr.ts) and shared/account-service-fake.ts behind browser routes.
 * No user herdr session, no real account, no network.
 *
 * T is a PC whose relay names no hosted app URL (no `app`, OVIS_RELAY_APP_URL unset).
 * 1. A plain hosted pairing link still answers 409 relay_app_missing and opens no approval window, both asked
 *    directly and from the relay tab's QR code in T's own window (with the account off), which reports the missing app.
 * 2. T's own window, signed in, presses Add this PC to my account: T lists itself in the account and opens a
 *    local-only approval window, with no hosted URL made.
 * 3. A device of the account (the app shell, built and served locally as app.ovis.sh) opens T from My PCs and asks
 *    to join. The comparison is shown on T's own window only: no member can see or decide it remotely.
 * 4. The digits read off T's window are typed on the device, Approve is pressed on T's window, and the device lands
 *    in T's app while T joins the account.
 *
 * Run from the repository root after `bun run build`:
 *   TMPDIR=/var/tmp/ovis-ui UI_EVIDENCE_DIR=<dir> bun .issue/70/evidence/e2e/account-approval-no-app.ts
 */
import "../../../../scripts/test-herdr.ts";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium, type BrowserContext, type Page, type Request } from "playwright-core";
import { startBunRelay } from "../../../../relay/bun.ts";
import { createServer } from "../../../../server/index.ts";
import { RelayService } from "../../../../server/relay/service.ts";
import { UsageService } from "../../../../server/usage.ts";
import { FakeAccountService } from "../../../../shared/account-service-fake.ts";
import { chromePath } from "../../../../scripts/chrome-path.ts";
import { servePagesSite } from "../../../../scripts/pages-static.ts";
import { relayBrowserSocket } from "../../../../scripts/relay-browser-bridge.ts";
import { openSettingsPage } from "../../../../scripts/settings-page.ts";

const repo = resolve(import.meta.dir, "../../../..");
const APP = "https://app.ovis.sh";
const ACCOUNT_SERVICE = "https://account.ovis.sh";
const ACCT = "acct_github";
const RELAY = "wss://relay.test";
const evidence = process.env["UI_EVIDENCE_DIR"] || null;
if (evidence) mkdirSync(evidence, { recursive: true });
const log: string[] = [];
const note = (line: string): void => { log.push(line); console.log(line); };
const cleanup: (() => unknown)[] = [];
const shot = async (page: Page, name: string): Promise<void> => { if (evidence) await page.screenshot({ path: join(evidence, `issue70-${name}.png`) }); };
const until = async (check: () => boolean | Promise<boolean>, what: string, ms = 30_000): Promise<void> => {
  for (const deadline = Date.now() + ms; !(await check());) {
    if (Date.now() > deadline) throw new Error(`${what}: not within ${ms} ms`);
    await Bun.sleep(50);
  }
};

delete process.env["OVIS_RELAY_APP_URL"];
// read per page load (server/static.ts accountShell): off for the hosted-link check, then on for the account flow
delete process.env["OVIS_ACCOUNT_SERVICE_URL"];
process.env["OVIS_ACCOUNT_OPENS_ALL"] = "0";

const relay = startBunRelay({ port: 0, limits: { perAddressPerMinute: 10_000, globalPerMinute: 10_000 } });
cleanup.push(() => relay.stop());
const relayUrl = (url: string): string => { const target = new URL(url); return `ws://127.0.0.1:${relay.port}${target.pathname}${target.search}`; };
const fake = new FakeAccountService();

const tState = mkdtempSync(join(tmpdir(), "ovis-issue70-t-"));
cleanup.push(() => rmSync(tState, { recursive: true, force: true }));
const synced = Promise.withResolvers<void>();
const tRelay = new RelayService({ stateDir: tState, relay: RELAY, connect: (url) => {
  const socket = new WebSocket(relayUrl(url));
  socket.addEventListener("message", (event) => { if (typeof event.data === "string" && event.data.includes('"sync"')) synced.resolve(); });
  return socket;
} });
cleanup.push(() => tRelay.shutdown());
const herdrConfigPath = join(tState, "config.toml");
writeFileSync(herdrConfigPath, "[ui]\ncopy_on_select = true\n");
const t = createServer({ port: 0, hostname: "127.0.0.1", stateDir: tState, token: "", tailscaleOwner: null, sidecar: false, registerBridge: false,
  relay: tRelay, herdrConfigPath, accountService: { url: ACCOUNT_SERVICE, fetch: (request) => fake.fetch(request) }, accountOpensAll: false,
  usage: new UsageService(undefined, []), tailnetPcs: { readStatus: async () => null }, sshCandidates: { sshDir: join(tState, "no-ssh"), home: tState, readStatus: async () => null } });
cleanup.push(() => t.stop());
const tBase = `http://127.0.0.1:${t.port}`;
const post = (path: string, headers: Record<string, string> = {}) => fetch(`${tBase}${path}`, { method: "POST", headers: { origin: tBase, "x-herdr-update": "1", ...headers } });
assert.equal((await post("/api/relay/start")).status, 200, "T's relay starts");
await Promise.race([synced.promise, Bun.sleep(15_000).then(() => { throw new Error("T did not sync with the relay"); })]);
const services = t.context.services;
const approvals = services.relay.approvals;
assert.equal(services.relay.status().app, "", "T's relay names no hosted app URL");
note(`T: relay ${services.relay.status().phase}, app ${JSON.stringify(services.relay.status().app)}, server_id ${services.relay.currentIdentity()?.server_id}`);

const shellDir = mkdtempSync(join(tmpdir(), "ovis-issue70-shell-"));
cleanup.push(() => rmSync(shellDir, { recursive: true, force: true }));
const built = Bun.spawnSync([process.execPath, "--bun", join(repo, "node_modules/.bin/vite"), "build", "--mode", "shell", "--outDir", shellDir, "--emptyOutDir", "--logLevel", "warn"], { cwd: repo, stdout: "inherit", stderr: "inherit", env: { ...process.env, OVIS_ACCOUNT_SERVICE_URL: ACCOUNT_SERVICE } });
if (built.exitCode !== 0) throw new Error(`the shell build failed with exit code ${built.exitCode}`);
const site = servePagesSite(shellDir, 0, "127.0.0.1");
cleanup.push(() => site.stop(true));
const shellOrigin = `http://127.0.0.1:${site.port}`;

async function routeAccount(context: BrowserContext, allow: string): Promise<void> {
  await context.route(/^https:\/\/account\.ovis\.sh\//, async (route) => {
    const request = route.request();
    const cors = { "access-control-allow-origin": allow, "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "GET, POST, PUT, DELETE" };
    if (request.method() === "OPTIONS") { await route.fulfill({ status: 204, headers: cors }); return; }
    const body = request.postDataBuffer();
    const answer = await fake.fetch(new Request(request.url(), { method: request.method(), headers: request.headers(), ...(body === null ? {} : { body }) }));
    const location = answer.headers.get("location");
    if (answer.status === 302 && location !== null && location.startsWith(`${APP}/`)) {
      await route.fulfill({ status: 200, contentType: "text/html", body: `<!doctype html><meta http-equiv="refresh" content="0;url=${location.replaceAll("&", "&amp;").replaceAll('"', "&quot;")}">` });
      return;
    }
    await route.fulfill({ status: answer.status, headers: { ...Object.fromEntries(answer.headers), ...cors }, body: Buffer.from(await answer.arrayBuffer()) });
  });
}

const browser = await chromium.launch({ headless: true, executablePath: chromePath(), args: ["--no-sandbox"] });
cleanup.push(() => browser.close());
let code = 0;
const open: { name: string; page: Page }[] = [];
try {
  const pageErrors: string[] = [];

  // 1. the plain hosted link: still refused without an app, and no window
  for (const headers of [{}, { "x-ovis-local-only": "1" }]) {
    const answer = await post("/api/relay/link", headers);
    const body = await answer.json() as { error?: { code: string } };
    assert.equal(answer.status, 409);
    assert.equal(body.error?.code, "relay_app_missing");
    note(`boundary: POST /api/relay/link ${JSON.stringify(headers)} -> ${answer.status} ${body.error?.code}`);
  }
  assert.equal(approvals.windowOpen(), false, "a refused hosted link opened no window");
  assert.equal(approvals.localOnlyOpen(), false);
  note("boundary: no approval window open after the refused hosted links");

  // 1b. the relay tab's QR code is a real hosted pairing link request: it reports the missing app and opens no window
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US" });
    cleanup.push(() => context.close());
    await context.addInitScript(() => localStorage.setItem("ovis:settings", JSON.stringify({ language: "en" })));
    await context.route("**/api/access", (route) => route.fulfill({ json: { port: 0, tailscale: { state: "missing", dns_name: null, serving_url: null, serve_command: null, serve_url: null } } }));
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    page.on("pageerror", (error) => pageErrors.push(`T (account off): ${error.message}`));
    const asked: string[] = [];
    page.on("requestfinished", async (request: Request) => {
      if (request.method() !== "POST" || !new URL(request.url()).pathname.startsWith("/api/relay/")) return;
      const response = await request.response();
      asked.push(`${new URL(request.url()).pathname} x-ovis-offer=${request.headers()["x-ovis-offer"] ?? "-"} -> ${response?.status()} ${JSON.stringify(await response?.json().catch(() => null))}`);
    });
    await page.goto(tBase, { waitUntil: "domcontentloaded" });
    await page.locator(".conn-live").waitFor({ state: "attached" });
    await page.keyboard.press("ControlOrMeta+Shift+Comma");
    await openSettingsPage(page, "PCs & devices");
    await page.locator('.settings-dialog [data-section="devices"]').getByRole("button", { name: "Add a connection", exact: true }).click();
    const connect = page.getByRole("dialog", { name: "Add a connection", exact: true });
    await connect.locator('.connect-tabs [data-tab="relay"]').click();
    const panel = connect.locator('[data-tab-panel="relay"]');
    await panel.getByText("No relay app is set up on this PC: name one with OVIS_RELAY_APP_URL.", { exact: true }).waitFor();
    await shot(page, "0-t-hosted-link-missing-app");
    note(`boundary: T's relay tab QR code (account off) asked: ${asked.join("; ")}; it shows "No relay app is set up on this PC: name one with OVIS_RELAY_APP_URL."`);
    assert.ok(asked.length > 0 && asked.every((line) => /^\/api\/relay\/(code|link|offer) x-ovis-offer=- -> 409 /.test(line) && line.includes("relay_app_missing")), "the QR code asked a hosted link and got relay_app_missing");
    assert.equal(approvals.windowOpen(), false, "and opened no window");
    note(`boundary: approval window open after the QR code's request: ${approvals.windowOpen()}`);
    await context.close();
  }
  process.env["OVIS_ACCOUNT_SERVICE_URL"] = ACCOUNT_SERVICE;

  // 2. T's own window adds T to the account
  const tContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-US" });
  cleanup.push(() => tContext.close());
  await tContext.addInitScript(() => localStorage.setItem("ovis:settings", JSON.stringify({ language: "en" })));
  await tContext.route("**/api/access", (route) => route.fulfill({ json: { port: 0, tailscale: { state: "missing", dns_name: null, serving_url: null, serve_command: null, serve_url: null } } }));
  await routeAccount(tContext, "*");
  const tPage = await tContext.newPage();
  open.push({ name: "t", page: tPage });
  tPage.setDefaultTimeout(20_000);
  tPage.on("pageerror", (error) => pageErrors.push(`T: ${error.message}`));
  const links: { headers: Record<string, string>; status: number; body: Record<string, unknown> }[] = [];
  tPage.on("requestfinished", async (request: Request) => {
    if (request.method() !== "POST" || new URL(request.url()).pathname !== "/api/relay/link") return;
    const response = await request.response();
    links.push({ headers: request.headers(), status: response?.status() ?? 0, body: await response?.json().catch(() => ({})) ?? {} });
  });
  await tPage.goto(tBase, { waitUntil: "domcontentloaded" });
  await tPage.evaluate(({ url, account, accessToken }) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open("ovis-account", 1);
    request.onupgradeneeded = () => { request.result.createObjectStore("account"); };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction("account", "readwrite");
      tx.objectStore("account").put({ service: url, account, provider: "github", access_token: accessToken, refresh_token: "fixture-refresh", expires_at: Date.now() + 3_600_000 }, "session");
      tx.oncomplete = () => { request.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }), { url: ACCOUNT_SERVICE, account: ACCT, accessToken: fake.issueToken(ACCT) });
  await tPage.reload({ waitUntil: "domcontentloaded" });
  await tPage.locator(".conn-live").waitFor({ state: "attached" });
  await tPage.keyboard.press("ControlOrMeta+Shift+Comma");
  await openSettingsPage(tPage, "PCs & devices");
  await tPage.locator('.settings-dialog [data-section="devices"]').getByRole("button", { name: "Add a connection", exact: true }).click();
  const sheet = tPage.getByRole("dialog", { name: "Add a connection", exact: true });
  await sheet.locator('.connect-tabs [data-tab="relay"]').click();
  const tab = sheet.locator('[data-tab-panel="relay"]');
  const add = tab.getByRole("button", { name: "Add this PC to my account", exact: true });
  await add.waitFor();
  await shot(tPage, "1-t-before-add");
  await add.click();
  const serverId = services.relay.currentIdentity()!.server_id;
  await until(() => fake.pcs(ACCT).some((pc) => pc.server_id === serverId), "T listed itself in the account");
  const listing = fake.pcs(ACCT).find((pc) => pc.server_id === serverId)!;
  const name = listing.label;
  note(`T listed: server_id ${serverId}, label ${JSON.stringify(name)}, relay ${listing.relay}`);
  assert.equal(listing.relay, RELAY);
  const asked = links.at(-1);
  assert.ok(asked, "T's page asked /api/relay/link");
  assert.equal(asked.headers["x-ovis-offer"], "1");
  assert.equal(asked.headers["x-ovis-local-only"], "1");
  assert.equal(asked.status, 200);
  assert.equal(asked.body["url"], undefined, "no hosted URL was made");
  assert.equal(typeof asked.body["offer"], "object");
  note(`T page: POST /api/relay/link x-ovis-offer=1 x-ovis-local-only=1 -> ${asked.status}, answer keys ${Object.keys(asked.body).sort().join(",")}`);
  assert.equal(approvals.windowOpen(), true);
  assert.equal(approvals.localOnlyOpen(), true);
  note(`T approval window: open ${approvals.windowOpen()}, local-only ${approvals.localOnlyOpen()}`);
  await tab.getByText(`On another device of your account, choose Add on ${name}.`, { exact: true }).waitFor();
  await shot(tPage, "2-t-waiting");

  // 3. a device of the account asks to join T
  const remoteSeen: number[] = [];
  const stopRemote = approvals.subscribeRemote((list) => remoteSeen.push(list.length));
  cleanup.push(stopRemote);
  const dContext = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark", serviceWorkers: "block" });
  cleanup.push(() => dContext.close());
  await dContext.routeWebSocket(/^wss:\/\/relay\.test\//, (ws) => relayBrowserSocket(ws, () => relayUrl(ws.url())));
  await dContext.route(/^https:\/\/app\.ovis\.sh\//, async (route) => {
    const url = new URL(route.request().url());
    try { await route.fulfill({ response: await route.fetch({ url: `${shellOrigin}${url.pathname}${url.search}` }) }); } catch {}
  });
  await routeAccount(dContext, APP);
  await dContext.addInitScript(() => { if (localStorage.getItem("ovis:settings") === null) localStorage.setItem("ovis:settings", JSON.stringify({ language: "en", theme: "dark" })); });
  const d = await dContext.newPage();
  open.push({ name: "device", page: d });
  d.setDefaultTimeout(20_000);
  d.on("pageerror", (error) => pageErrors.push(`device: ${error.message}`));
  await d.goto(`${APP}/`);
  await d.getByRole("heading", { name: "Connect a PC" }).waitFor();
  await d.locator('[data-tab-panel="relay"]').getByRole("button", { name: "Continue with GitHub" }).click();
  // the sign-in's return goes to the PC the account just listed and asks to join it, or the front page lists it
  const typed = d.getByRole("textbox", { name: `Number on ${name}` });
  const row = d.locator('main.relay-add-screen[data-account-state="signed-in"]').locator(".relay-add-saved-pc", { hasText: name });
  await typed.or(row).first().waitFor({ timeout: 45_000 });
  if (await typed.count() === 0) {
    await shot(d, "3-device-my-pcs");
    note(`device: My PCs lists ${name}; opening it`);
    await row.click();
    const joinSheet = d.locator('[role=dialog][data-add-pc-mode="new"][data-add-pc-phase="confirm"]');
    await joinSheet.waitFor({ timeout: 45_000 });
    await joinSheet.getByRole("button", { name: "Ask to join" }).click();
    await typed.waitFor();
  }
  assert.equal(new URL(d.url()).pathname, `/s/${serverId}/`, "the device is on T's own page");
  note(`device: signed in to ${ACCT} on the app shell; at ${new URL(d.url()).pathname} it asks for the number on ${name}`);
  await shot(d, "3-device-asks-number");

  const prompt = tPage.locator(".relay-pairing-prompt").first();
  await prompt.waitFor({ timeout: 45_000 });
  const waiting = approvals.list();
  note(`T prompt: list ${JSON.stringify(waiting.map(({ label, intent, local_only }) => ({ label, intent, local_only })))}, remoteList ${approvals.remoteList().length}, ownJoins ${approvals.ownJoins().length}`);
  assert.equal(waiting.length, 1);
  assert.equal(waiting[0]!.local_only, true, "the comparison is T's own to decide");
  assert.equal(approvals.remoteList().length, 0, "no member can see or decide it remotely");
  const promptText = await prompt.innerText();
  note(`T prompt text: ${JSON.stringify(promptText)}`);
  const digits = waiting[0]!.digits;
  assert.ok(promptText.replace(/\s/g, "").includes(digits), "T's window shows the digits");
  await shot(tPage, "4-t-local-prompt");
  await shot(d, "4-device-number");

  // 4. typed on the device, approved on T
  await typed.fill(digits);
  await d.locator("[role=dialog]").getByRole("button", { name: "Add this PC" }).click();
  await d.getByText(`Approve this device on ${name} within 90 seconds to finish.`).waitFor();
  await shot(d, "5-device-waits-for-t");
  note(`T approvals before Approve: list ${approvals.list().length}, window open ${approvals.windowOpen()}, local-only ${approvals.localOnlyOpen()}`);
  await prompt.getByRole("button", { name: "Approve", exact: true }).click();
  note(`T approvals right after Approve: list ${approvals.list().length}`);
  await d.locator(".app").waitFor({ timeout: 45_000 });
  await tPage.locator(".relay-pairing-prompt").waitFor({ state: "detached" });
  await until(() => services.devices.account() === ACCT, `T joined ${ACCT}`, 75_000);
  note(`device: in T's app at ${new URL(d.url()).pathname}; T's account is now ${services.devices.account()}`);
  await shot(d, "6-device-in-t");
  await shot(tPage, "6-t-after");
  assert.deepEqual(remoteSeen.filter((count) => count > 0), [], "the remote list never carried T's join");
  assert.deepEqual(pageErrors, [], "no page error");
  note("PASS issue #70: with no hosted app URL, T listed itself from its own window and opened a local-only window; a device of the account (the app shell) signed in and asked to join T; the comparison showed on T's window only (remote list empty throughout); the digits typed on the device and Approve on T's window finished the join; a plain hosted link still answered relay_app_missing and opened no window");
} catch (error) {
  code = 1;
  note(`FAIL issue #70: ${error instanceof Error ? error.stack ?? error.message : String(error)}`);
  for (const { name, page } of open) {
    await shot(page, `fail-${name}`).catch(() => {});
    note(`FAIL ${name} page shows: ${JSON.stringify((await page.locator("[role=dialog]").last().innerText({ timeout: 2_000 }).catch(() => "")).slice(0, 400))}`);
  }
} finally {
  if (evidence) writeFileSync(join(evidence, "issue70-e2e.log"), `${log.join("\n")}\n`);
  for (const close of cleanup.reverse()) {
    try { await close(); } catch {}
  }
}
process.exit(code);
