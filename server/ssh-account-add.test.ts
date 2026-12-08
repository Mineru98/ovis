import { expect, test } from "bun:test";
import { dlopen, FFIType, ptr } from "bun:ffi";
import { spawnSync } from "node:child_process";
import { cpSync, lstatSync, mkdtempSync, mkdirSync, readlinkSync, rmSync, statSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = mkdtempSync(join(tmpdir(), "ovis-ssh-docker-"));
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("DOCKER_") && !key.startsWith("BUILDX_") && !key.startsWith("BUILDKIT_")));
Object.assign(env, { HOME: root, DOCKER_CONFIG: join(root, "docker") });
const docker = (args: string[], timeout = 300_000) => spawnSync("docker", ["--host", "unix:///run/docker.sock", ...args], { env, encoding: "utf8", timeout });

async function localDaemon(): Promise<string> {
  if (process.env["DOCKER_HOST"] || process.env["DOCKER_CONTEXT"]) return "custom Docker endpoint cannot be verified";
  if (process.platform !== "linux") return "local Docker daemon cannot be verified on this platform";
  try {
    for (const path of ["/", "/run", "/run/docker.sock"]) {
      const stat = lstatSync(path);
      if (stat.uid !== 0 || (path !== "/run/docker.sock" && (stat.mode & 0o022) !== 0) || stat.isSymbolicLink()) return "Docker socket path is not protected from replacement";
    }
    const executable = statSync("/usr/bin/dockerd");
    if (executable.uid !== 0 || (executable.mode & 0o022) !== 0) return "Docker daemon executable is not protected";
    const socket = connect("/run/docker.sock");
    await new Promise<void>((resolve, reject) => { socket.once("connect", resolve); socket.once("error", reject); });
    try {
      const fd = (socket as unknown as { _handle: { fd: number } })._handle.fd;
      const lib = dlopen("libc.so.6", { getsockopt: { args: [FFIType.i32, FFIType.i32, FFIType.i32, FFIType.ptr, FFIType.ptr], returns: FFIType.i32 } });
      try {
        const credentials = new Int32Array(3);
        const length = new Uint32Array([credentials.byteLength]);
        const SOL_SOCKET = 1, SO_PEERCRED = 17;
        if (lib.symbols.getsockopt(fd, SOL_SOCKET, SO_PEERCRED, ptr(credentials), ptr(length)) !== 0 || length[0] !== credentials.byteLength) return "cannot identify Docker socket peer";
        const [pid, uid] = credentials;
        if (uid !== 0 || readlinkSync(`/proc/${pid}/exe`) !== "/usr/bin/dockerd") return "Docker socket peer is not a verified local dockerd";
        const peer = statSync(`/proc/${pid}/exe`);
        if (peer.dev !== executable.dev || peer.ino !== executable.ino) return "Docker socket peer executable does not match dockerd";
      } finally { lib.close(); }
    } finally { socket.destroy(); }
    return "";
  } catch { return "cannot verify Docker socket peer and protected path"; }
}

let unavailable = await localDaemon();
if (!unavailable) {
  const probe = docker(["info", "--format", "{{.ServerVersion}}"], 10_000);
  unavailable = probe.error?.message || (probe.status !== 0 ? probe.stderr.trim() || `docker info exited ${probe.status}` : "");
}
if (unavailable) console.warn(`SSH account tests skipped: Docker unavailable or unverified: ${unavailable}`);

const files = [
  "server/ssh-account-add.fixture.ts", "server/account/recovery.ts", "server/machine-security.ts", "server/ssh.ts", "server/ssh-askpass.ts",
  "server/auth.ts", "server/herdr-discovery.ts", "server/remote-bundle.ts", "server/entries.ts",
  "server/herdr-core/discovery.ts", "server/herdr/client.ts", "server/access.ts", "server/file-view.ts", "server/http.ts",
  "shared/machines.ts", "server/remote-json.ts", "server/file-pool.ts", "shared/portal.ts", "server/shell-agent.ts",
  "server/herdr-core/core-socket.ts", "server/user-home.ts", "server/herdr-sidebar.ts", "server/herdr/test-session.ts",
  "server/runtime/capabilities.ts", "server/connection-diagnostics.ts", "server/herdr/line-reader.ts", "server/gjc-runtime.ts",
  "server/dsh.ts", "server/windows-processes.ts", "server/powershell.ts", "server/agent-identity.ts", "server/omo.ts",
  "shared/agent-catalog.ts", "shared/pane-tokens.ts", "server/files.ts", "server/windows-share.ts", "shared/web-policy.ts",
  "server/herdr-core/worktrees.ts", "server/gjc-native.ts", "server/process-start.ts", "server/darwin-process.ts",
  "server/omp-process.ts", "server/tool-output.ts", "server/conversation-shared.ts", "server/foreground-job.ts",
  "server/directory-entries.ts", "shared/agent-names.ts", "shared/gjc-native.ts",
];

test.skipIf(!!unavailable)("SSH account tests run against a disposable container account", () => {
  const context = join(root, "context");
  const repo = fileURLToPath(new URL("..", import.meta.url));
  const image = `ovis-ssh-test-${process.pid}-${Date.now()}`;
  try {
    for (const file of files) {
      const source = join(repo, file);
      if (!lstatSync(source).isFile()) throw new Error(`SSH fixture source is not a regular file: ${file}`);
      const target = join(context, file === "server/ssh-account-add.fixture.ts" ? "server/container-ssh-account-add.test.ts" : file);
      mkdirSync(dirname(target), { recursive: true });
      cpSync(source, target);
    }
    const buildContext = join(root, "build");
    mkdirSync(buildContext);
    writeFileSync(join(buildContext, "Dockerfile"), `FROM oven/bun:1\nUSER root\nRUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y openssh-server openssh-client && rm -rf /var/lib/apt/lists/* && mkdir -p /run/sshd && useradd -m -s /bin/sh fixture-user && passwd -d fixture-user\nWORKDIR /app\nUSER fixture-user\nENV HOME=/home/fixture-user USER=fixture-user LOGNAME=fixture-user\nCMD ["timeout", "120", "bun", "test", "server/container-ssh-account-add.test.ts"]\n`);
    const build = docker(["build", "-t", image, buildContext]);
    expect(build.status, build.stdout + build.stderr + (build.error?.message ?? "")).toBe(0);
    const result = docker(["run", "--rm", "--network", "none", "--mount", `type=bind,src=${context},dst=/app,readonly`, image]);
    expect(result.status, result.stdout + result.stderr + (result.error?.message ?? "")).toBe(0);
    const output = result.stdout + result.stderr;
    console.log(output.trim());
    if (/^\s*3 pass$/m.test(output)) {
      expect(output).toContain("SSH stdio socket test skipped: OpenSSH 9.4 or newer not detected");
      expect(output).toMatch(/^\s*1 skip$/m);
    } else expect(output).toMatch(/^\s*4 pass$/m);
    expect(output).toContain("0 fail");
  } finally {
    docker(["image", "rm", image], 30_000);
  }
}, 600_000);

process.on("exit", () => rmSync(root, { recursive: true, force: true }));
