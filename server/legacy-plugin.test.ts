import { afterAll, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { LEGACY_PLUGIN_IDS, PLUGIN_ID } from "../shared/plugin-id.ts";
import type { InstalledPluginInfo } from "./herdr/client.ts";
import { legacyPluginReader } from "./legacy-plugin.ts";

const scratch = mkdtempSync(join(tmpdir(), "ovis-legacy-plugin-"));
const checkout = join(scratch, "checkout"), other = join(scratch, "other"), linked = join(scratch, "linked");
mkdirSync(checkout);
mkdirSync(other);
symlinkSync(checkout, linked, "junction");
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const entry = (id: string, root = checkout): InstalledPluginInfo => ({ plugin_id: id, name: "Ovis", version: "0.5.14", enabled: true, plugin_root: root });

function herdr(...plugins: InstalledPluginInfo[]) {
  const fake = { asked: 0, list: async () => { fake.asked++; return plugins; } };
  return fake;
}

const source = { OVIS_SOURCE_ROOT: checkout };
const ask = (list: () => Promise<InstalledPluginInfo[]>, options: Parameters<typeof legacyPluginReader>[0] = {}) =>
  legacyPluginReader({ env: source, compiled: false, platform: "linux", list, ...options });

describe("an install under an old plugin id", () => {
  it.each([...LEGACY_PLUGIN_IDS])("is reported for %s", async (id) => {
    expect(await ask(herdr(entry(id)).list)()).toEqual({ id, from_source: true });
  });

  it("is not reported for the current id", async () => {
    expect(await ask(herdr(entry(PLUGIN_ID)).list)()).toBeNull();
  });

  it("is not reported for an old id registered at another folder", async () => {
    expect(await ask(herdr(entry(PLUGIN_ID), entry(LEGACY_PLUGIN_IDS[0], other)).list)()).toBeNull();
  });

  it("is found by the folder's real path", async () => {
    expect(await ask(herdr(entry(LEGACY_PLUGIN_IDS[0], linked)).list)()).toMatchObject({ id: LEGACY_PLUGIN_IDS[0] });
  });

  it("is the compiled plugin's checkout, not the folder of its binary", async () => {
    const env = { OVIS_PLUGIN_CHECKOUT: checkout, OVIS_SOURCE_ROOT: join(checkout, ".ovis", "server") };
    expect(await ask(herdr(entry(LEGACY_PLUGIN_IDS[0])).list, { env, compiled: true })()).toEqual({ id: LEGACY_PLUGIN_IDS[0], from_source: false });
  });

  it.each([
    ["with no checkout named", { env: {} }],
    ["on Windows, where a start does not move it", { platform: "win32" as const }],
  ])("is not asked of herdr %s", async (_, options) => {
    const fake = herdr(entry(LEGACY_PLUGIN_IDS[0]));
    expect(await ask(fake.list, options)()).toBeNull();
    expect(fake.asked).toBe(0);
  });

  it.each([LEGACY_PLUGIN_IDS[0], PLUGIN_ID])("keeps herdr's first answer (%s)", async (id) => {
    const fake = herdr(entry(id));
    const read = ask(fake.list);
    const first = await read();
    expect(await read()).toEqual(first);
    expect(fake.asked).toBe(1);
  });

  it("asks again after herdr did not answer", async () => {
    const fake = herdr(entry(LEGACY_PLUGIN_IDS[0]));
    let down = true;
    const read = ask(async () => { if (down) throw new Error("herdr is not answering"); return fake.list(); });
    expect(await read()).toBeNull();
    down = false;
    expect(await read()).toEqual({ id: LEGACY_PLUGIN_IDS[0], from_source: true });
  });
});
