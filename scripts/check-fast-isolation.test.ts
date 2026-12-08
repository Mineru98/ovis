import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";

test("fast steps and their children do not inherit a host herdr session", () => {
  const root = mkdtempSync(join(tmpdir(), "check-fast-env-"));
  try {
    const env: Record<string, string | undefined> = { ...process.env, HOME: root, XDG_CONFIG_HOME: root, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(root, "no-global-config"), HERDR_SOCKET: "/sentinel/socket", HERDR_SOCKET_PATH: "/sentinel/path", HERDR_PANE_ID: "sentinel-pane", HERDR_SOMETHING_NEW: "sentinel-new", HC_SOCKET: "/sentinel/hc", HC_SESSION: "sentinel-session", CHECK_DIR: ".check" };
    delete env["CHECK_REPORT"];
    delete env["GITHUB_EVENT_NAME"];
    delete env["GITHUB_EVENT_PATH"];
    const git = (...args: string[]) => {
      const result = spawnSync("git", ["-C", root, ...args], { env, encoding: "utf8" });
      if (result.status !== 0) throw new Error(result.stderr);
    };
    git("init", "-q");
    git("config", "user.name", "test");
    git("config", "user.email", "test@example.invalid");
    writeFileSync(join(root, ".gitignore"), "node_modules/\n.check/\ndist/\n");
    writeFileSync(join(root, "probe.js"), `const fs = require('node:fs'); const cp = require('node:child_process'); const child = cp.spawnSync(process.execPath, ['-e', 'process.stdout.write(JSON.stringify(process.env))'], { encoding: 'utf8' }); fs.appendFileSync('node_modules/seen', JSON.stringify([process.env, JSON.parse(child.stdout)]) + '\\n'); if (process.argv[2] === 'build') { fs.mkdirSync('dist', { recursive: true }); fs.writeFileSync('dist/index.html', 'fixture'); }`);
    writeFileSync(join(root, "package.json"), JSON.stringify({ scripts: Object.fromEntries(["generate:types", "generate:themes", "typecheck", "build", "test:unit"].map((name) => [name, `${JSON.stringify(process.execPath)} probe.js ${name}`])) }));
    git("add", ".gitignore", "probe.js", "package.json");
    git("commit", "-qm", "fixture");
    const actionlint = join(root, "node_modules", ".cache", "actionlint-1.7.12", "actionlint");
    mkdirSync(join(root, "node_modules", ".cache", "actionlint-1.7.12"), { recursive: true });
    writeFileSync(actionlint, "#!/bin/sh\nexit 0\n");
    chmodSync(actionlint, 0o755);
    const result = spawnSync(process.execPath, [fileURLToPath(new URL("./check.ts", import.meta.url)), "fast"], { cwd: root, env, encoding: "utf8", timeout: 60_000 });
    expect(result.status, result.stdout + result.stderr).toBe(0);
    const observations = readFileSync(join(root, "node_modules", "seen"), "utf8").trim().split("\n").map((line) => JSON.parse(line) as Record<string, string>[]);
    expect(observations).toHaveLength(5);
    const home = observations[0]![0]!["HOME"]!;
    expect(home).not.toBe(root);
    expect(home).toContain("ovis-fast-");
    for (const pair of observations) for (const seen of pair) {
      for (const name of ["HERDR_SOCKET", "HERDR_SOCKET_PATH", "HERDR_PANE_ID", "HERDR_SOMETHING_NEW", "HC_SOCKET", "HC_SESSION"]) expect(seen[name]).toBeUndefined();
      expect(seen["HOME"]).toBe(home);
      for (const name of ["XDG_CONFIG_HOME", "XDG_STATE_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_RUNTIME_DIR"]) expect(seen[name]!.startsWith(`${home}${sep}`)).toBe(true);
    }
    expect(existsSync(home)).toBe(false);
  } finally { rmSync(root, { recursive: true, force: true }); }
}, 90_000);
