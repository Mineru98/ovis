import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";

test("fast steps and their children do not inherit a host herdr session", () => {
  const root = mkdtempSync(join(tmpdir(), "check-fast-env-"));
  try {
    const env: Record<string, string | undefined> = { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("HERDR_") && !name.startsWith("HC_"))), HOME: root, XDG_CONFIG_HOME: root, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(root, "no-global-config"), HERDR_SOCKET: "/sentinel/socket", HERDR_SOCKET_PATH: "/sentinel/path", HERDR_PANE_ID: "sentinel-pane", HERDR_SOMETHING_NEW: "sentinel-new", HC_SOCKET: "/sentinel/hc", HC_SESSION: "sentinel-session", CHECK_DIR: ".check" };
    env["HC_SOMETHING_NEW"] = "sentinel-hc-new";
    env["GITHUB_BASE_REF"] = "missing-branch";
    delete env["GITHUB_BASE_SHA"];
    delete env["CI_MERGE_REQUEST_TARGET_BRANCH_SHA"];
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
    const bin = join(root, "node_modules", "bin");
    mkdirSync(bin, { recursive: true });
    for (const name of ["node", "git", "ps"]) {
      const executable = Bun.which(name);
      if (!executable) throw new Error(`${name} not found`);
      const wrapper = join(bin, name);
      writeFileSync(wrapper, `#!/bin/sh\nprintf '%s\\n' ${JSON.stringify(name)}" $*" >> ${JSON.stringify(join(root, "node_modules", "invocations"))}\nenv | grep -E '^(HERDR_|HC_)' >> ${JSON.stringify(join(root, "node_modules", "leaks"))} || :\nexec ${JSON.stringify(executable)} "$@"\n`);
      chmodSync(wrapper, 0o755);
    }
    env["PATH"] = `${bin}${process.platform === "win32" ? ";" : ":"}${env["PATH"]}`;
    const psProbe = spawnSync(process.execPath, ["-e", `const { processStart } = await import(${JSON.stringify(fileURLToPath(new URL("./check.ts", import.meta.url)))}); processStart(process.pid, "darwin");`], { cwd: root, env, encoding: "utf8" });
    expect(psProbe.status, psProbe.stderr).toBe(0);
    const result = spawnSync(process.execPath, [fileURLToPath(new URL("./check.ts", import.meta.url)), "fast"], { cwd: root, env, encoding: "utf8", timeout: 60_000 });
    expect(result.status, result.stdout + result.stderr).toBe(0);
    const invocations = readFileSync(join(root, "node_modules", "invocations"), "utf8");
    expect(invocations).toContain("node --version");
    expect(invocations).toContain("git config user.email");
    expect(invocations).toContain("ps -o lstart= -p ");
    expect(invocations).toContain("rev-parse --verify --quiet --end-of-options missing-branch^{commit}");
    expect(readFileSync(join(root, "node_modules", "leaks"), "utf8")).toBe("");
    const observations = readFileSync(join(root, "node_modules", "seen"), "utf8").trim().split("\n").map((line) => JSON.parse(line) as Record<string, string>[]);
    expect(observations).toHaveLength(5);
    const home = observations[0]![0]!["HOME"]!;
    expect(home).not.toBe(root);
    expect(home).toContain("ovis-fast-");
    for (const pair of observations) for (const seen of pair) {
      for (const name of ["HERDR_SOCKET", "HERDR_SOCKET_PATH", "HERDR_PANE_ID", "HERDR_SOMETHING_NEW", "HC_SOCKET", "HC_SESSION", "HC_SOMETHING_NEW"]) expect(seen[name]).toBeUndefined();
      expect(seen["HOME"]).toBe(home);
      for (const name of ["XDG_CONFIG_HOME", "XDG_STATE_HOME", "XDG_DATA_HOME", "XDG_CACHE_HOME", "XDG_RUNTIME_DIR"]) expect(seen[name]!.startsWith(`${home}${sep}`)).toBe(true);
    }
    expect(existsSync(home)).toBe(false);
  } finally { rmSync(root, { recursive: true, force: true }); }
}, 90_000);
