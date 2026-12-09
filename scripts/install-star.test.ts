import { afterAll, describe, expect, it, setDefaultTimeout } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { platform, tmpdir } from "node:os";
import { join } from "node:path";

/**
 * install.sh's last step, the GitHub star: the whole script, run as `curl … | sh` runs it, on a
 * PATH that holds only what it needs. herdr, node, curl and gh are stand-ins, so nothing is
 * installed, no herdr is touched, nothing is fetched, and no star is read or given.
 */

const ROOT = join(import.meta.dir, "..");
const MENTION = "a GitHub star helps other herdr users find it";
const QUESTION = "star it now with the GitHub account gh is signed in to? [y/N]";
const CTRL_C = "\x03";
/**
 * When a run of install.sh counts as hung: it ends in about a second alone, in many on a PC busy
 * with other checks. Each test waits for the installer's own end (and for its question before
 * typing), bounded by this.
 */
const RUN_ENDS_WITHIN_MS = 45_000;
setDefaultTimeout(RUN_ENDS_WITHIN_MS + 15_000);

function deadline(child: { kill: (signal?: NodeJS.Signals) => void }): () => boolean {
  let hung = false;
  const timer = setTimeout(() => { hung = true; child.kill("SIGKILL"); }, RUN_ENDS_WITHIN_MS);
  return () => { clearTimeout(timer); return hung; };
}
type Gh = "starred" | "not" | "refuses" | "denied" | "upstream" | "signed-out" | "hangs" | "stubborn" | "lingering";
const STAND_INS: Record<string, string> = {
  herdr: `case "$*" in
  --version) echo "herdr 0.9.3" ;;
  "plugin list") [ ! -e "$SCRATCH/installed" ] || echo "mineru98.ovis 0.0.0"; for id in devswha.ovis devswha.herdr-web-ui; do [ ! -e "$SCRATCH/old/$id" ] || echo "$id 0.0.0"; done ;;
  "plugin list --json")
    # a herdr whose list cannot be read: install.sh learns no plugin root
    [ ! -e "$SCRATCH/no-json" ] || exit 1
    printf '{"result":{"plugins":['
    [ ! -e "$SCRATCH/installed" ] || printf '{"plugin_id":"mineru98.ovis","plugin_root":"%s"},' "$SCRATCH/plugin"
    for id in devswha.ovis devswha.herdr-web-ui; do [ ! -e "$SCRATCH/old/$id" ] || printf '{"plugin_id":"%s","plugin_root":"%s"},' "$id" "$SCRATCH/old/$id"; done
    printf '{"plugin_id":"someone.else","plugin_root":"/nowhere"}]}}\\n' ;;
  # under the id the ref's manifest names
  "plugin install "*)
    printf '%s\n' "\${OVIS_FROM_SOURCE:-}" > "$SCRATCH/plugin-source"
    id=$(cat "$SCRATCH/ref-id" 2>/dev/null || echo mineru98.ovis)
    if [ "$id" = mineru98.ovis ]; then
      : > "$SCRATCH/installed"
    else
      mkdir -p "$SCRATCH/old/$id/scripts"
      cp "$SCRATCH/plugin/scripts/plugin.ts" "$SCRATCH/old/$id/scripts/plugin.ts"
    fi
    echo "Installed $id" ;;
  "plugin config-dir "*)
    if [ -e "$SCRATCH/kill-migration" ] && [ -e "$SCRATCH/herdr-config/mineru98.ovis/.ovis-migration-pending" ] && [ "$3" != mineru98.ovis ]; then
      rm "$SCRATCH/kill-migration"
      kill -KILL "$PPID"
      exit 1
    fi
    echo "$SCRATCH/herdr-config/$3" ;;
  "plugin uninstall devswha."*) echo "$*" >> "$SCRATCH/herdr.calls"; rm -r "$SCRATCH/old/$3" ;;
  "status server --json") if [ -e "$SCRATCH/running" ]; then echo '{"running":true}'; else echo '{"running":false}'; fi ;;
  "plugin action invoke "*) ;;
  *) echo "unexpected herdr $*" >&2; exit 1 ;;
esac`,
  node: `case "$1" in -p) case "$(uname -m)" in aarch64 | arm64) echo "22 arm64" ;; *) echo "22 x64" ;; esac ;; *) echo v22.0.0 ;; esac`,
  curl: `echo "$*" >> "$SCRATCH/curl.calls"
case "$*" in
  # a release from before the compiled server: no ovis-server.json
  *" https://github.com/Mineru98/ovis-releases/releases/download/$OVIS_REF/ovis-server.json") printf 404; echo "curl: (22) The requested URL returned error: 404" >&2; exit 22 ;;
  *) echo "unexpected curl $*" >&2; exit 1 ;;
esac`,
  "xdg-open": `echo "$*" > "$SCRATCH/open.tmp" && mv "$SCRATCH/open.tmp" "$SCRATCH/open.calls"`,
  open: `echo "$*" > "$SCRATCH/open.tmp" && mv "$SCRATCH/open.tmp" "$SCRATCH/open.calls"`,
  gh: `echo "$*" >> "$SCRATCH/gh.calls"
mode=$(cat "$SCRATCH/gh.mode")
# the gh that never answers leaves its pid, for the test to see it was ended rather than done
[ "$mode" != hangs ] || { echo $$ > "$SCRATCH/gh.pid"; exec sleep 60; }
[ "$mode" != stubborn ] || { trap '' TERM; echo $$ > "$SCRATCH/gh.pid"; exec sleep 60; }
# a child that keeps gh's output open after gh itself has answered and gone
[ "$mode" != lingering ] || { sleep 60 & echo $! > "$SCRATCH/gh-child.pid"; }
case "$*" in
  *"--method PUT"*) [ "$mode" != refuses ] || { echo "gh: Not Found (HTTP 404)" >&2; exit 1; }; exit 0 ;;
esac
case "$mode" in
  starred) printf 'HTTP/2.0 204 No Content\\n\\n' ;;
  not | refuses | lingering) printf 'HTTP/2.0 404 Not Found\\n\\n{"message":"Not Found"}\\n'; echo "gh: Not Found (HTTP 404)" >&2; exit 1 ;;
  denied) printf 'HTTP/2.0 403 Forbidden\\n\\n'; echo "gh: Resource not accessible by personal access token (HTTP 403)" >&2; exit 1 ;;
  upstream) printf 'HTTP/2.0 500 Internal Server Error\\n\\n'; echo "gh: upstream answered HTTP 404 (HTTP 500)" >&2; exit 1 ;;
  signed-out) echo "To get started with GitHub CLI, please run:  gh auth login" >&2; exit 4 ;;
esac`,
};

/**
 * One PC per test, since the tests run side by side: a home directory, and a PATH that holds only
 * what install.sh runs, so that a gh the real PC has is not on it.
 */
class Pc {
  readonly scratch = mkdtempSync(join(tmpdir(), "herdr-install-star-"));

  /** `perl: false`: a PC without perl, which the question needs to empty the typed-ahead input */
  constructor(gh?: Gh, options: { perl?: boolean } = {}) {
    pcs.push(this.scratch);
    const bin = join(this.scratch, "bin");
    mkdirSync(bin);
    mkdirSync(join(this.scratch, "plugin", "scripts"), { recursive: true });
    writeFileSync(join(this.scratch, "plugin", "scripts", "plugin.ts"), `import { existsSync } from "node:fs";\nif (process.argv[2] === "phone") console.log("the phone step");\nif (process.argv[2] === "status" && existsSync(process.env.SCRATCH + "/running")) console.log("running http://127.0.0.1:7317 (pid 1234)");\n`);
    for (const tool of ["sh", "bash", "cat", "uname", "ldd", "grep", "git", "tar", "awk", "sed", "mktemp", "rm", "sleep", "perl", "mv", "mkdir", "cp", "chmod", "ln"]) {
      if (tool === "perl" && options.perl === false) continue;
      const real = Bun.which(tool);
      if (!real) continue;
      if (tool !== "bash") { symlinkSync(real, join(bin, tool)); continue; }
      // Record the real terminal read's outcome before the installer goes on.
      writeFileSync(join(bin, "bash"), `#!/bin/sh
case "$3" in
  ovis-star)
    '${real}' "$@"
    status=$?
    echo "$status" > "$SCRATCH/read.status"
    exit "$status" ;;
esac
exec '${real}' "$@"
`);
      chmodSync(join(bin, "bash"), 0o755);
    }
    symlinkSync(process.execPath, join(bin, "bun"));
    for (const name of gh ? ["herdr", "node", "curl", "xdg-open", "open", "gh"] : ["herdr", "node", "curl", "xdg-open", "open"]) {
      writeFileSync(join(bin, name), `#!/bin/sh\n${STAND_INS[name]!}\n`);
      chmodSync(join(bin, name), 0o755);
    }
    if (gh) writeFileSync(join(this.scratch, "gh.mode"), gh);
  }

  running(): this { writeFileSync(join(this.scratch, "running"), ""); return this; }
  /** a plugin installed under the old id `id`, whose `stop` notes the state dir it was run with */
  legacy(id = "devswha.herdr-web-ui", options: { stopFails?: boolean; token?: string } = {}): this {
    const scripts = join(this.scratch, "old", id, "scripts");
    mkdirSync(scripts, { recursive: true });
    writeFileSync(join(scripts, "plugin.ts"), options.stopFails
      ? `if (process.argv[2] === "stop") process.exit(1);\n`
      : `import { appendFileSync } from "node:fs";\nif (process.argv[2] === "stop") appendFileSync(process.env.SCRATCH + "/stopped", process.env.HERDR_PLUGIN_STATE_DIR + "\\n");\n`);
    const config = join(this.scratch, "herdr-config", id);
    mkdirSync(config, { recursive: true });
    writeFileSync(join(config, "env"), `OVIS_TOKEN=${options.token ?? "kept-secret"}\n`, { mode: 0o600 });
    return this;
  }
  has(id: string): boolean { return existsSync(join(this.scratch, "old", id)); }
  /** the old ids whose server was stopped, by the state dir `stop` was given */
  stopped(): string[] {
    const log = join(this.scratch, "stopped");
    return existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((dir) => dir.replace(join(this.scratch, ".local", "state", "herdr", "plugins") + "/", "")) : [];
  }
  uninstalled(): string[] {
    const log = join(this.scratch, "herdr.calls");
    return existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").map((call) => call.replace("plugin uninstall ", "")) : [];
  }
  token(id: string): string | null {
    const file = join(this.scratch, "herdr-config", id, "env");
    return existsSync(file) ? readFileSync(file, "utf8") : null;
  }
  async opened(wait: boolean): Promise<string | null> {
    const calls = join(this.scratch, "open.calls");
    const readCalls = (): string | null => {
      if (!existsSync(calls)) return null;
      const value = readFileSync(calls, "utf8").trim();
      return value || null;
    };
    const existing = readCalls();
    if (existing !== null || !wait) return existing;

    // polled, not watched: a PC busy with other checks can be out of inotify instances (EMFILE)
    for (const deadline = Date.now() + RUN_ENDS_WITHIN_MS; ;) {
      const value = readCalls();
      if (value !== null || Date.now() > deadline) return value;
      await Bun.sleep(25);
    }
  }
  refNames(id: string): this { writeFileSync(join(this.scratch, "ref-id"), id); return this; }
  installed(): this { writeFileSync(join(this.scratch, "installed"), ""); return this; }
  ghCalls(): string[] {
    const log = join(this.scratch, "gh.calls");
    return existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
  }
  stars(): number { return this.ghCalls().filter((call) => call.includes("--method PUT")).length; }
  alive(file: "gh.pid" | "gh-child.pid"): boolean {
    const pid = Number(readFileSync(join(this.scratch, file), "utf8"));
    try { process.kill(pid, 0); return true; } catch { return false; }
  }
  /**
   * How the question's read ended, by its exit status: 0 an answer read, 1 the end of input, 142
   * (128 + SIGALRM) its timeout expired, 130 a Ctrl-C; null when it never ran or its shell was
   * ended before it could tell. Written before the installer goes on.
   */
  answerRead(): number | null {
    const file = join(this.scratch, "read.status");
    return existsSync(file) ? Number(readFileSync(file, "utf8").trim()) : null;
  }
  private environment(extra: Record<string, string> = {}): Record<string, string> {
    return { PATH: join(this.scratch, "bin"), HOME: this.scratch, TMPDIR: this.scratch, SCRATCH: this.scratch, SHELL: "/bin/sh", TERM: "xterm", OVIS_REF: "v0.5.15", OVIS_FROM_SOURCE: "1", ...extra };
  }

  async unattended(extra?: Record<string, string>): Promise<{ out: string; exitCode: number }> {
    const child = Bun.spawn(["sh"], { cwd: this.scratch, env: this.environment(extra), stdin: Bun.file(join(ROOT, "install.sh")), stdout: "pipe", stderr: "pipe" });
    const ended = deadline(child);
    const [out, err, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    if (ended()) throw new Error(`install.sh did not end within ${RUN_ENDS_WITHIN_MS} ms; it printed:\n${out + err}`);
    return { out: out + err, exitCode };
  }

  /**
   * At a terminal (script(1) gives one), the script on stdin as under `curl … | sh`. `typed` goes
   * to the terminal once the question is on it; without `typed` nobody is there. `typedAhead` is
   * typed as the install starts, long before the question. The wrapping shell survives Ctrl-C as
   * the user's own shell does, and reports the installer's exit code.
   */
  async atTerminal(typed: string | null, extra?: Record<string, string>, typedAhead?: string, background = false, observeAfterExit = false): Promise<{ out: string; exitCode: number; asked: boolean }> {
    // a background job of a shell with job control: its own process group, not the terminal's foreground
    const install = background ? `bash -c 'set -m; (cat "${join(ROOT, "install.sh")}" | sh) & wait %1'` : `cat "${join(ROOT, "install.sh")}" | sh`;
    const command = `trap : INT; ${install}; echo "exit=$?"`;
    const child = Bun.spawn([Bun.which("script")!, "-qec", command, "/dev/null"], { cwd: this.scratch, env: this.environment(extra), stdin: "pipe", stdout: "pipe", stderr: "pipe" });
    let out = "";
    let answered = false;
    let again: ReturnType<typeof setInterval> | undefined;
    // The installer can end before what is typed reaches it (Ctrl-C is pressed until it lands). As
    // script(1) exits it closes its end of the pipe, and until it is reaped a write there throws
    // EPIPE: nobody is left to read the keys, and the test's own checks tell whether that was right.
    const type = (text: string) => {
      try {
        child.stdin.write(text);
        child.stdin.flush();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EPIPE") throw error;
      }
    };
    const ended = deadline(child);
    if (typedAhead) type(typedAhead);
    const decoder = new TextDecoder();
    try {
      if (observeAfterExit) await child.exited;
      for await (const chunk of child.stdout) {
        out += decoder.decode(chunk, { stream: true });
        if (answered || typed === null || !out.includes(QUESTION)) continue;
        answered = true;
        type(typed);
        // The question is on the terminal a moment before the installer reads the answer. Typed text
        // waits in the terminal for that; Ctrl-C is a signal and does not, so it is pressed until it lands.
        if (typed === CTRL_C) again = setInterval(() => type(CTRL_C), 100);
      }
      await child.exited;
    } finally {
      clearInterval(again);
    }
    child.stdin.end();
    if (ended()) throw new Error(`install.sh did not end within ${RUN_ENDS_WITHIN_MS} ms at a terminal; it printed:\n${out}`);
    return { out, exitCode: Number(/exit=(\d+)/.exec(out)?.[1] ?? -1), asked: out.includes(QUESTION) };
  }
}
const pcs: string[] = [];
afterAll(() => { for (const scratch of pcs) rmSync(scratch, { recursive: true, force: true }); });

describe.skipIf(platform() === "win32")("install.sh over an install under an old plugin id", () => {
  for (const id of ["devswha.ovis", "devswha.herdr-web-ui"]) it.concurrent(`stops ${id}, brings its token to the new id and removes it`, async () => {
    const pc = new Pc().legacy(id);
    const { out, exitCode } = await pc.unattended();
    expect(exitCode, out).toBe(0);
    expect(out).toContain("Installed mineru98.ovis");
    expect(pc.stopped()).toEqual([id]);
    expect(pc.token("mineru98.ovis")).toBe("OVIS_TOKEN=kept-secret\n");
    expect(statSync(join(pc.scratch, "herdr-config", "mineru98.ovis", "env")).mode & 0o777).toBe(0o600);
    expect(pc.uninstalled()).toEqual([id]);
  });

  it.concurrent("moves both old ids, with the newest one's settings, and a second run moves nothing", async () => {
    const pc = new Pc().legacy("devswha.herdr-web-ui", { token: "older" }).legacy("devswha.ovis", { token: "newer" });
    const { out, exitCode } = await pc.unattended();
    expect(exitCode, out).toBe(0);
    expect(pc.token("mineru98.ovis")).toBe("OVIS_TOKEN=newer\n");
    expect(pc.uninstalled()).toEqual(["devswha.ovis", "devswha.herdr-web-ui"]);
    const again = await pc.unattended();
    expect(again.exitCode, again.out).toBe(0);
    expect(again.out).toContain("already installed as a herdr plugin");
    expect(pc.uninstalled()).toEqual(["devswha.ovis", "devswha.herdr-web-ui"]);
  });

  it.concurrent("finishes a move cut off after the new id was installed", async () => {
    const pc = new Pc().legacy("devswha.ovis").installed();
    const { out, exitCode } = await pc.unattended();
    expect(exitCode, out).toBe(0);
    expect(pc.token("mineru98.ovis")).toBe("OVIS_TOKEN=kept-secret\n");
    expect(pc.uninstalled()).toEqual(["devswha.ovis"]);
  });

  it.concurrent("keeps deleted files deleted after a complete migration", async () => {
    const pc = new Pc().legacy("devswha.ovis");
    const old = join(pc.scratch, "herdr-config", "devswha.ovis");
    const next = join(pc.scratch, "herdr-config", "mineru98.ovis");
    writeFileSync(join(old, ".env"), "OVIS_AUTO_UPDATE=0\n", { mode: 0o640 });
    mkdirSync(next, { recursive: true });
    let result = await pc.unattended();
    expect(result.exitCode, result.out).toBe(0);
    expect(statSync(join(next, ".env")).mode & 0o777).toBe(0o640);
    rmSync(join(next, ".env"));
    pc.legacy("devswha.ovis");
    result = await pc.unattended();
    expect(result.exitCode, result.out).toBe(0);
    expect(existsSync(join(next, ".env"))).toBe(false);
    rmSync(join(next, "env"));
    pc.legacy("devswha.ovis");
    result = await pc.unattended();
    expect(result.exitCode, result.out).toBe(0);
    expect(existsSync(join(next, "env"))).toBe(false);
    expect(existsSync(join(old, ".env"))).toBe(true);
  });

  it.concurrent("leaves an unrecorded existing destination intact", async () => {
    const pc = new Pc().legacy("devswha.ovis");
    const old = join(pc.scratch, "herdr-config", "devswha.ovis");
    const next = join(pc.scratch, "herdr-config", "mineru98.ovis");
    writeFileSync(join(old, ".env"), "OVIS_AUTO_UPDATE=0\n");
    mkdirSync(next, { recursive: true });
    writeFileSync(join(next, "env"), "OVIS_TOKEN=mine\n");
    const result = await pc.unattended();
    expect(result.exitCode, result.out).toBe(0);
    expect(result.out).toContain("deleted or an earlier migration may have stopped");
    expect(result.out).toContain(old);
    expect(result.out).toContain(next);
    expect(result.out).toContain("cp -pi");
    expect(readFileSync(join(next, "env"), "utf8")).toBe("OVIS_TOKEN=mine\n");
    expect(existsSync(join(next, ".env"))).toBe(false);
    expect(existsSync(join(old, ".env"))).toBe(true);
  });

  it.concurrent("resumes a recorded interrupted migration without overwriting existing settings", async () => {
    const pc = new Pc().legacy("devswha.ovis");
    const old = join(pc.scratch, "herdr-config", "devswha.ovis");
    const next = join(pc.scratch, "herdr-config", "mineru98.ovis");
    writeFileSync(join(old, ".env"), "OVIS_AUTO_UPDATE=0\n", { mode: 0o640 });
    mkdirSync(next, { recursive: true });
    writeFileSync(join(next, "env"), "OVIS_TOKEN=mine\n");
    writeFileSync(join(next, ".ovis-migration-pending"), "1 devswha.ovis\n");
    const result = await pc.unattended();
    expect(result.exitCode, result.out).toBe(0);
    expect(readFileSync(join(next, "env"), "utf8")).toBe("OVIS_TOKEN=mine\n");
    expect(readFileSync(join(next, ".env"), "utf8")).toBe("OVIS_AUTO_UPDATE=0\n");
    expect(statSync(join(next, ".env")).mode & 0o777).toBe(0o640);
  });

  it.concurrent("resumes after the installer migration process is killed", async () => {
    const pc = new Pc().legacy("devswha.ovis");
    const old = join(pc.scratch, "herdr-config", "devswha.ovis");
    const next = join(pc.scratch, "herdr-config", "mineru98.ovis");
    writeFileSync(join(old, ".env"), "OVIS_AUTO_UPDATE=0\n");
    writeFileSync(join(pc.scratch, "kill-migration"), "");
    const interrupted = await pc.unattended();
    expect(interrupted.exitCode, interrupted.out).not.toBe(0);
    expect(existsSync(join(next, ".ovis-migration-pending"))).toBe(true);
    expect(pc.has("devswha.ovis")).toBe(true);
    const resumed = await pc.unattended();
    expect(resumed.exitCode, resumed.out).toBe(0);
    expect(readFileSync(join(next, "env"), "utf8")).toBe("OVIS_TOKEN=kept-secret\n");
    expect(readFileSync(join(next, ".env"), "utf8")).toBe("OVIS_AUTO_UPDATE=0\n");
    expect(existsSync(join(old, ".env"))).toBe(true);
  });

  it.concurrent("resumes after a lock holder dies while plugin and installer migrate together", async () => {
    const pc = new Pc().legacy("devswha.ovis");
    const old = join(pc.scratch, "herdr-config", "devswha.ovis");
    const next = join(pc.scratch, "herdr-config", "mineru98.ovis");
    mkdirSync(next, { recursive: true });
    writeFileSync(join(old, ".env"), "OVIS_AUTO_UPDATE=0\n");
    writeFileSync(join(next, "env"), "OVIS_TOKEN=mine\n");
    writeFileSync(join(next, ".ovis-migration-pending"), "1 devswha.ovis\n");
    const holder = Bun.spawn([Bun.which("perl")!, "-e", 'use Fcntl qw(:DEFAULT :flock); sysopen(my $f, $ARGV[0], O_RDWR|O_CREAT, 0600) or die $!; flock($f, LOCK_EX) or die $!; $|=1; print "locked\\n"; sleep 60', join(next, ".ovis-migration.lock.guard")], { stdout: "pipe", stderr: "pipe" });
    try {
      expect(new TextDecoder().decode((await holder.stdout.getReader().read()).value)).toBe("locked\n");
      const plugin = Bun.spawn([process.execPath, join(ROOT, "scripts", "plugin.ts"), "status"], {
        env: { ...process.env, HOME: pc.scratch, PATH: join(pc.scratch, "bin"), HERDR_PLUGIN_CONFIG_DIR: next, HERDR_PLUGIN_STATE_DIR: join(pc.scratch, "state"), OVIS_STATE_DIR: join(pc.scratch, "app-state") },
        stdout: "pipe", stderr: "pipe",
      });
      const install = pc.unattended();
      holder.kill("SIGKILL");
      await holder.exited;
      const [pluginExit, pluginErr, result] = await Promise.all([plugin.exited, new Response(plugin.stderr).text(), install]);
      expect(pluginExit, pluginErr).toBe(0);
      expect(result.exitCode, result.out).toBe(0);
      expect(readFileSync(join(next, "env"), "utf8")).toBe("OVIS_TOKEN=mine\n");
      expect(readFileSync(join(next, ".env"), "utf8")).toBe("OVIS_AUTO_UPDATE=0\n");
      expect(existsSync(join(next, ".ovis-migration-complete"))).toBe(true);
      rmSync(join(next, ".env"));
      pc.legacy("devswha.ovis");
      const again = await pc.unattended();
      expect(again.exitCode, again.out).toBe(0);
      expect(existsSync(join(next, ".env"))).toBe(false);
      expect(existsSync(join(old, ".env"))).toBe(true);
    } finally {
      holder.kill("SIGKILL");
    }
  });

  it.concurrent("keeps the old plugin and settings when migration needs Perl but it is unavailable", async () => {
    const pc = new Pc(undefined, { perl: false }).legacy("devswha.ovis");
    const result = await pc.unattended();
    expect(result.exitCode, result.out).not.toBe(0);
    expect(result.out).toContain("settings migration requires Perl");
    expect(pc.has("devswha.ovis")).toBe(true);
    expect(pc.uninstalled()).toEqual([]);
    expect(pc.token("mineru98.ovis")).toBeNull();
  });

  it.concurrent("moves nothing while the old id's server will not stop", async () => {
    // removed with its server still up, the old checkout would keep serving: the new start finds the port answering
    const pc = new Pc().legacy("devswha.ovis", { stopFails: true });
    const { out, exitCode } = await pc.unattended();
    expect(exitCode, out).not.toBe(0);
    expect(out).toContain("could not stop the server of the old id devswha.ovis");
    expect(out).not.toContain("Installed mineru98.ovis");
    expect(pc.uninstalled()).toEqual([]);
    expect(pc.token("mineru98.ovis")).toBeNull();
  });
});

describe.skipIf(platform() === "win32")("install.sh with a release from before a rename", () => {
  const LEGACY = "devswha.herdr-web-ui";
  for (const [ref, id] of [["v0.4.13", LEGACY], ["v0.4.14", "devswha.ovis"], ["v0.5.14", "devswha.ovis"]] as const) {
    it.concurrent(`installs ${ref} under ${id} on a fresh PC`, async () => {
      const pc = new Pc().refNames(id);
      const { out, exitCode } = await pc.unattended({ OVIS_REF: ref });
      expect(exitCode, out).toBe(0);
      expect(out).toContain(`Installed ${id}`);
      expect(existsSync(join(pc.scratch, "curl.calls"))).toBe(false);
      expect(existsSync(join(pc.scratch, "installed"))).toBe(false);
    });

    it.concurrent(`leaves an install under ${id} running when the release is ${ref}`, async () => {
      const pc = new Pc().legacy(id);
      const { out, exitCode } = await pc.unattended({ OVIS_REF: ref });
      expect(exitCode, out).toBe(0);
      expect(out).toContain("already installed as a herdr plugin");
      expect(pc.stopped()).toEqual([]);
      expect(pc.uninstalled()).toEqual([]);
      expect(pc.token("mineru98.ovis")).toBeNull();
      expect(pc.has(id)).toBe(true);
    });
  }

  it.concurrent("moves the oldest id to devswha.ovis for v0.5.14, the release before the new id", async () => {
    const pc = new Pc().legacy(LEGACY).refNames("devswha.ovis");
    const { out, exitCode } = await pc.unattended({ OVIS_REF: "v0.5.14" });
    expect(exitCode, out).toBe(0);
    expect(pc.token("devswha.ovis")).toBe("OVIS_TOKEN=kept-secret\n");
    expect(pc.uninstalled()).toEqual([LEGACY]);
  });

  it.concurrent("explains why a private branch cannot replace an installed legacy plugin", async () => {
    const pc = new Pc().legacy("devswha.ovis");
    const { out, exitCode } = await pc.unattended({ OVIS_REF: "main" });
    expect(exitCode, out).not.toBe(0);
    expect(out).toContain("Use a version tag to migrate the existing plugin devswha.ovis");
    expect(pc.stopped()).toEqual([]);
    expect(pc.uninstalled()).toEqual([]);
    expect(existsSync(join(pc.scratch, "installed"))).toBe(false);
    expect(existsSync(join(pc.scratch, "curl.calls"))).toBe(false);
  });

  it.concurrent("has herdr build a branch from its own sources, and a release without a compiled server as it is", async () => {
    const branch = new Pc();
    const built = await branch.unattended({ OVIS_REF: "feat/x", OVIS_FROM_SOURCE: "" });
    expect(built.exitCode, built.out).toBe(0);
    expect(readFileSync(join(branch.scratch, "plugin-source"), "utf8")).toBe("1\n");
    const prefixed = new Pc();
    const selected = await prefixed.unattended({ OVIS_REF: "v1.2.3-feature", OVIS_FROM_SOURCE: "" });
    expect(selected.exitCode, selected.out).toBe(0);
    expect(readFileSync(join(prefixed.scratch, "plugin-source"), "utf8")).toBe("1\n");
    const release = new Pc();
    const old = await release.unattended({ OVIS_REF: "v0.4.14", OVIS_FROM_SOURCE: "" });
    expect(old.exitCode, old.out).not.toBe(0);
    expect(old.out).toContain("has no supported server release");
    expect(existsSync(join(release.scratch, "plugin-source"))).toBe(false);
  });

  it.concurrent("finds a fresh branch install under the old id herdr reports", async () => {
    const pc = new Pc().refNames(LEGACY);
    const { out, exitCode } = await pc.unattended({ OVIS_REF: "old-branch" });
    expect(exitCode, out).toBe(0);
    expect(out).toContain("Installed devswha.herdr-web-ui");
  });
});

describe.skipIf(platform() === "win32")("install.sh without a terminal", () => {
  it.concurrent("does not call gh or request a star on a first install", async () => {
    const pc = new Pc("not");
    const { out, exitCode } = await pc.unattended();
    expect(exitCode, out).toBe(0);
    expect(out).not.toContain(MENTION);
    expect(pc.ghCalls()).toEqual([]);
  });

  it.concurrent("stays quiet on a rerun, and does not ask gh", async () => {
    const pc = new Pc("not").installed();
    const { out, exitCode } = await pc.unattended();
    expect(exitCode).toBe(0);
    expect(out).toContain("already installed as a herdr plugin");
    expect(out).not.toContain(MENTION);
    expect(pc.ghCalls()).toEqual([]);
  });

  it.concurrent("says the installed commit on a rerun with OVIS_REF, and installs nothing", async () => {
    const pc = new Pc().installed();
    const plugin = join(pc.scratch, "plugin");
    for (const args of [["init", "-q"], ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "x"]]) {
      expect(await Bun.spawn(["git", "-C", plugin, ...args], { stdout: "ignore", stderr: "inherit" }).exited).toBe(0);
    }
    const head = (await new Response(Bun.spawn(["git", "-C", plugin, "rev-parse", "HEAD"], { stdout: "pipe" }).stdout).text()).trim();
    const { out, exitCode } = await pc.unattended({ OVIS_REF: "feat/x" });
    expect(exitCode, out).toBe(0);
    expect(out).toContain(head.slice(0, 12));
    expect(existsSync(join(pc.scratch, "plugin-source"))).toBe(false);
  });

  it.concurrent("says the installed commit on a rerun with OVIS_REF also where mktemp cannot make a file for git's stderr", async () => {
    const pc = new Pc().installed();
    const plugin = join(pc.scratch, "plugin");
    for (const args of [["init", "-q"], ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "x"]]) {
      expect(await Bun.spawn(["git", "-C", plugin, ...args], { stdout: "ignore", stderr: "inherit" }).exited).toBe(0);
    }
    const head = (await new Response(Bun.spawn(["git", "-C", plugin, "rev-parse", "HEAD"], { stdout: "pipe" }).stdout).text()).trim();
    // a mktemp that fails, as on a full or read-only temporary folder
    const mktemp = join(pc.scratch, "bin", "mktemp");
    rmSync(mktemp);
    writeFileSync(mktemp, "#!/bin/sh\necho 'mktemp: failed to create file' >&2\nexit 1\n");
    chmodSync(mktemp, 0o755);
    const { out, exitCode } = await pc.unattended({ OVIS_REF: "feat/x" });
    expect(exitCode, out).toBe(0);
    expect(out).toContain(`the installed checkout is at commit ${head.slice(0, 12)}; OVIS_REF does not move`);
  });

  it.concurrent("says no commit when herdr names no plugin root, rather than the one of the directory it runs in", async () => {
    const pc = new Pc().installed();
    writeFileSync(join(pc.scratch, "no-json"), "");
    for (const args of [["init", "-q"], ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "x"]]) {
      expect(await Bun.spawn(["git", "-C", pc.scratch, ...args], { stdout: "ignore", stderr: "inherit" }).exited).toBe(0);
    }
    const here = (await new Response(Bun.spawn(["git", "-C", pc.scratch, "rev-parse", "HEAD"], { stdout: "pipe" }).stdout).text()).trim();
    const { out } = await pc.unattended({ OVIS_REF: "feat/x" });
    expect(out).toContain("already installed as a herdr plugin");
    expect(out).not.toContain(here.slice(0, 12));
  });

  it.concurrent("says no commit for a plugin folder that is not a checkout itself but sits inside another repository", async () => {
    const pc = new Pc().installed();
    for (const args of [["init", "-q"], ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "x"]]) {
      expect(await Bun.spawn(["git", "-C", pc.scratch, ...args], { stdout: "ignore", stderr: "inherit" }).exited).toBe(0);
    }
    const around = (await new Response(Bun.spawn(["git", "-C", pc.scratch, "rev-parse", "HEAD"], { stdout: "pipe" }).stdout).text()).trim();
    const { out, exitCode } = await pc.unattended({ OVIS_REF: "feat/x" });
    expect(exitCode, out).toBe(0);
    expect(out).toContain("OVIS_REF does not move an installed Ovis");
    expect(out).not.toContain(around.slice(0, 12));
  });

  it.concurrent("says what git said where it fails at the checkout's top level, and no commit", async () => {
    const pc = new Pc().installed();
    const plugin = join(pc.scratch, "plugin");
    for (const args of [["init", "-q"], ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "x"]]) {
      expect(await Bun.spawn(["git", "-C", plugin, ...args], { stdout: "ignore", stderr: "inherit" }).exited).toBe(0);
    }
    const head = (await new Response(Bun.spawn(["git", "-C", plugin, "rev-parse", "HEAD"], { stdout: "pipe" }).stdout).text()).trim();
    // git refusing a repository it takes for another user's, with no config of this PC's that trusts every folder
    const { out, exitCode } = await pc.unattended({ OVIS_REF: "feat/x", GIT_TEST_ASSUME_DIFFERENT_OWNER: "1", GIT_CONFIG_GLOBAL: join(pc.scratch, "no-config"), GIT_CONFIG_NOSYSTEM: "1" });
    expect(exitCode, out).toBe(0);
    expect(out).toContain("git could not read the installed checkout's commit (fatal: detected dubious ownership");
    expect(out).not.toContain(head.slice(0, 12));
  });

  it.concurrent("reads only git's stdout as the prefix and the commit, also where git warns on stderr while it answers", async () => {
    const pc = new Pc().installed();
    const plugin = join(pc.scratch, "plugin");
    for (const args of [["init", "-q"], ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", "commit", "-q", "--allow-empty", "-m", "x"]]) {
      expect(await Bun.spawn(["git", "-C", plugin, ...args], { stdout: "ignore", stderr: "inherit" }).exited).toBe(0);
    }
    const head = (await new Response(Bun.spawn(["git", "-C", plugin, "rev-parse", "HEAD"], { stdout: "pipe" }).stdout).text()).trim();
    // git answering, and warning on stderr as it does about a config file it cannot read
    const git = join(pc.scratch, "bin", "git");
    rmSync(git);
    writeFileSync(git, `#!/bin/sh\necho "warning: unable to access '/nowhere/.config/git/config': Permission denied" >&2\nexec '${Bun.which("git")}' "$@"\n`);
    chmodSync(git, 0o755);
    const { out, exitCode } = await pc.unattended({ OVIS_REF: "feat/x" });
    expect(exitCode, out).toBe(0);
    expect(out).toContain(`the installed checkout is at commit ${head.slice(0, 12)}; OVIS_REF does not move`);
    expect(out).not.toContain("unable to access");
  });

  it.concurrent("says nothing of git for a plugin folder git says is no repository", async () => {
    const pc = new Pc().installed();
    // nothing above the scratch folder is read as the repository around it
    const { out, exitCode } = await pc.unattended({ OVIS_REF: "feat/x", GIT_CEILING_DIRECTORIES: pc.scratch });
    expect(exitCode, out).toBe(0);
    expect(out).toContain("OVIS_REF does not move an installed Ovis");
    expect(out).not.toContain("git could not read");
  });


});

describe.skipIf(platform() === "win32")("install.sh and the browser", () => {
  it.concurrent("opens the app after a new install on a desktop", async () => {
    const pc = new Pc().running();
    const { out, exitCode } = await pc.unattended({ DISPLAY: ":0" });
    expect(exitCode).toBe(0);
    expect(out).toContain("opened http://127.0.0.1:7317 in your browser");
    expect(await pc.opened(true)).toBe("http://127.0.0.1:7317");
  });

  it.concurrent("does not open it again on a rerun", async () => {
    const pc = new Pc().running().installed();
    const { out, exitCode } = await pc.unattended({ DISPLAY: ":0" });
    expect(exitCode).toBe(0);
    expect(out).not.toContain("in your browser");
    expect(await pc.opened(false)).toBeNull();
  });

  it.concurrent("over SSH opens nothing and gives the tunnel", async () => {
    const pc = new Pc().running();
    const { out, exitCode } = await pc.unattended({ DISPLAY: ":0", SSH_CONNECTION: "10.0.0.2 50000 10.0.0.3 22" });
    expect(exitCode).toBe(0);
    expect(out).toContain("ssh -L 7317:127.0.0.1:7317");
    expect(await pc.opened(false)).toBeNull();
  });

  for (const [name, env] of [["OVIS_NO_OPEN", { OVIS_NO_OPEN: "1" }], ["CI", { CI: "1" }]] as const) {
    it.concurrent(`opens nothing with ${name} set, and says where the app is`, async () => {
      const pc = new Pc().running();
      const { out, exitCode } = await pc.unattended({ DISPLAY: ":0", ...env });
      expect(exitCode).toBe(0);
      expect(out).toContain("open http://127.0.0.1:7317 in your browser");
      expect(await pc.opened(false)).toBeNull();
    });
  }

  it.concurrent("opens nothing on a PC with no display and no BROWSER", async () => {
    const pc = new Pc().running();
    const { out, exitCode } = await pc.unattended();
    expect(exitCode).toBe(0);
    expect(out).toContain("open http://127.0.0.1:7317 in your browser");
    expect(await pc.opened(false)).toBeNull();
  });

  it.concurrent("opens nothing, and says nothing of it, when the app is not running", async () => {
    const pc = new Pc();
    const { out, exitCode } = await pc.unattended({ DISPLAY: ":0" });
    expect(exitCode).toBe(0);
    expect(out).not.toContain("in your browser");
    expect(await pc.opened(false)).toBeNull();
  });
});
