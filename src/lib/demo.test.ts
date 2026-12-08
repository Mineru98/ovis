import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { Window } from "happy-dom";

import { demoBuild } from "./demo.ts";

const global = globalThis as { __ovisDemo?: unknown };
afterEach(() => { delete global.__ovisDemo; });

describe("demoBuild", () => {
  it("is the demo only where the demo build marked the page, whatever its address", () => {
    expect(demoBuild()).toBe(false);
    global.__ovisDemo = true;
    expect(demoBuild()).toBe(true);
    for (const value of ["true", 1, {}]) {
      global.__ovisDemo = value;
      expect(demoBuild()).toBe(false);
    }
  });

  it("is marked by the demo's transport, which every demo build loads before the client", () => {
    expect(readFileSync(new URL("../../site/demo/transport.ts", import.meta.url), "utf8")).toContain('Reflect.set(window, "__ovisDemo", true);');
  });
});

describe("the demo page's header", () => {
  it("links only to the public releases repository, since the source repository is private", () => {
    const { DOMParser } = new Window();
    const page = new DOMParser().parseFromString(readFileSync(new URL("../../site/demo/index.html", import.meta.url), "utf8"), "text/html");
    expect([...page.querySelectorAll('[role="banner"] a')].map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Install it for real", "https://github.com/Mineru98/ovis-releases#readme"],
      ["GitHub", "https://github.com/Mineru98/ovis-releases"],
    ]);
  });
});
