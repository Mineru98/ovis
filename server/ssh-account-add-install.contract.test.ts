import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const unshare = Bun.which("unshare");
const bwrap = Bun.which("bwrap");
const ip = Bun.which("ip");
const herdr = Bun.which(process.env["OVIS_HERDR_BIN"] || "herdr");
const available = process.platform === "linux" && unshare && bwrap && ip && herdr && existsSync("/usr/sbin/sshd");
if (!available) console.warn("SSH installation contract skipped: isolated Linux namespace tools, herdr, or sshd unavailable");

test("the SSH installation fixture refuses the host account", () => {
  const result = spawnSync(process.execPath, ["test", "./scripts/ssh-account-add-install.test-helpers.ts"], {
    cwd: resolve(import.meta.dir, ".."),
    env: { ...process.env, HERDR_TEST_MODE: "unit" },
    encoding: "utf8",
    timeout: 30_000,
  });
  expect(result.status).not.toBe(0);
  expect(result.stdout + result.stderr).toContain("SSH installation fixture requires its isolated account");
});

test.skipIf(!available)("SSH installation and account add run in a disposable account", () => {
  const root = mkdtempSync(join(tmpdir(), "ovis-ssh-sandbox-"));
  try {
    const repo = resolve(import.meta.dir, "..");
    const app = join(root, "app");
    const tracked = spawnSync("git", ["ls-files", "-z"], { cwd: repo, encoding: "utf8" });
    if (tracked.status !== 0) throw new Error(`Cannot list fixture sources: ${tracked.stderr}`);
    const files = [...tracked.stdout.split("\0").filter((file) => file && !file.startsWith(".issue/")), "scripts/ssh-account-add-install.test-helpers.ts"];
    for (const file of files) {
      const source = join(repo, file);
      if (!existsSync(source)) continue;
      if (!lstatSync(source).isFile()) throw new Error(`Fixture source is not a regular file: ${file}`);
      const target = join(app, file);
      mkdirSync(dirname(target), { recursive: true });
      cpSync(source, target);
    }
    cpSync(join(repo, "node_modules"), join(app, "node_modules"), {
      recursive: true,
      verbatimSymlinks: true,
      filter: (path) => { const entry = lstatSync(path); return entry.isDirectory() || entry.isFile() || entry.isSymbolicLink(); },
    });
    writeFileSync(join(root, "passwd"), "fixture-user:x:1000:1000:Disposable fixture:/home/fixture-user:/bin/sh\nsshd:x:1000:1000:SSH privilege separation:/run/sshd:/usr/sbin/nologin\n");
    writeFileSync(join(root, "group"), "fixture-user:x:1000:\n");
    writeFileSync(join(root, "shadow"), "fixture-user::0:0:99999:7:::\nsshd:*:0:0:99999:7:::\n");
    writeFileSync(join(root, "marker"), "");
    const args = [
      "--user", "--map-root-user", "--net", "--", "/bin/sh", "-c",
      '"$1" link set lo up && shift && exec "$@"', "sh", ip!,
      unshare!, "--user", "--map-user", "1000", "--map-group", "1000", "--",
      bwrap!, "--unshare-user", "--unshare-pid", "--die-with-parent",
      "--ro-bind", "/usr", "/usr", "--symlink", "usr/bin", "/bin", "--symlink", "usr/sbin", "/sbin",
      "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64",
      "--proc", "/proc", "--dev", "/dev", "--tmpfs", "/tmp", "--tmpfs", "/run", "--dir", "/run/sshd",
      "--dir", "/etc", "--ro-bind", join(root, "passwd"), "/etc/passwd", "--ro-bind", join(root, "group"), "/etc/group",
      "--ro-bind", join(root, "shadow"), "/etc/shadow", "--ro-bind", join(root, "marker"), "/run/ovis-ssh-fixture",
      "--dir", "/home", "--dir", "/home/fixture-user", "--ro-bind", app, "/app",
      "--dir", "/opt", "--ro-bind", process.execPath, "/opt/bun", "--ro-bind", herdr!, "/opt/herdr",
      "--chdir", "/app", "--clearenv", "--setenv", "HOME", "/home/fixture-user", "--setenv", "USER", "fixture-user",
      "--setenv", "LOGNAME", "fixture-user", "--setenv", "PATH", "/opt:/usr/bin:/bin",
      "--setenv", "XDG_CONFIG_HOME", "/tmp/config", "--setenv", "HERDR_TEST_SESSION", "ovis-ssh-install",
      "--setenv", "OVIS_HERDR_BIN", "/opt/herdr",
      ...["user", "mnt", "pid", "net"].flatMap((name) => ["--setenv", `OVIS_HOST_NS_${name.toUpperCase()}`, readlinkSync(`/proc/self/ns/${name}`)]),
      "--", "/opt/bun", "test", "./scripts/ssh-account-add-install.test-helpers.ts",
    ];
    const result = spawnSync(unshare!, args, { encoding: "utf8", timeout: 300_000 });
    const output = result.stdout + result.stderr + (result.error?.message ?? "");
    expect(result.status, output).toBe(0);
    expect(output).toMatch(/^\s*1 pass$/m);
    expect(output).toMatch(/^\s*0 fail$/m);
    expect(output).not.toMatch(/^\s*\d+ skip$/m);
    console.log(output.trim());
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}, 320_000);
