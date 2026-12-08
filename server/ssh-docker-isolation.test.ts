import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";

test("custom Docker endpoints never receive SSH fixture source", () => {
  const root = mkdtempSync(join(tmpdir(), "ovis-docker-probe-"));
  try {
    const marker = join(root, "docker-called");
    const fakeDocker = join(root, "docker");
    writeFileSync(fakeDocker, `#!/bin/sh\ntouch '${marker}'\nexit 1\n`);
    chmodSync(fakeDocker, 0o755);
    for (const selection of [{ DOCKER_HOST: "unix:///tmp/forwarded.sock" }, { DOCKER_HOST: "tcp://127.0.0.1:2375" }, { DOCKER_CONTEXT: "remote" }]) {
      const env = { ...process.env, HOME: root, PATH: `${root}${delimiter}${process.env["PATH"] ?? ""}`, DOCKER_HOST: "", DOCKER_CONTEXT: "", ...selection };
      const result = spawnSync(process.execPath, ["test", fileURLToPath(new URL("./ssh-account-add.test.ts", import.meta.url))], { env, encoding: "utf8", timeout: 30_000 });
      expect(result.status, result.stdout + result.stderr).toBe(0);
      expect(result.stdout + result.stderr).toContain("custom Docker endpoint cannot be verified");
      expect(result.stdout + result.stderr).toContain("1 skip");
      expect(existsSync(marker)).toBe(false);
    }
  } finally { rmSync(root, { recursive: true, force: true }); }
});
