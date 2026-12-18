import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { bashCommand, shellEnvironment, shellPath, writeNodeDouble } from "../../tools/shell-test-fixture.mjs";

const script = fileURLToPath(new URL("./ci-registry-login.sh", import.meta.url));

function run(files) {
  const root = mkdtempSync(join(tmpdir(), "saydian-registry-login-"));
  try {
    const payload = join(root, "deploy");
    const bin = join(root, "bin");
    mkdirSync(payload);
    mkdirSync(bin);
    const calls = join(root, "docker-calls.log");
    writeNodeDouble(bin, "docker", `require('node:fs').appendFileSync(process.env.DOCKER_CALLS, process.argv.slice(2).join(' ')+'\\n');`);
    for (const file of files) writeFileSync(join(payload, file), "verified fixture");
    const result = spawnSync(bashCommand, ["-c", 'PATH="$FIXTURE_BIN:$PATH"; export PATH; exec bash "$FIXTURE_SCRIPT" "$FIXTURE_PAYLOAD"'], {
      encoding: "utf8",
      env: shellEnvironment(bin, { FIXTURE_BIN: shellPath(bin), FIXTURE_SCRIPT: shellPath(script), FIXTURE_PAYLOAD: shellPath(payload), GITHUB_TOKEN: "test-token", DOCKER_CALLS: calls }),
    });
    return {
      ...result,
      output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
      calls: existsSync(calls) ? readFileSync(calls, "utf8") : "",
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("offline image chunks bypass the slow registry login", () => {
  const result = run(["chunk-name", "image-chunk", "offline-transfer.json", "release-manifest.json"]);
  assert.equal(result.status, 0, result.output);
  assert.equal(result.calls, "");
});

test("normal deployment bundles still log in to GHCR", () => {
  const result = run(["release-manifest.json"]);
  assert.equal(result.status, 0, result.output);
  assert.match(result.calls, /^login ghcr\.io -u tangwu88 --password-stdin\n$/);
});

test("only a complete delta bundle skips the initial registry login", () => {
  assert.equal(run(["runtime.delta.json", "runtime.delta.gz", "release-manifest.json"]).calls, "");
  assert.match(run(["runtime.delta.json", "release-manifest.json"]).calls, /^login ghcr\.io /);
});

test("HTTPS probe skips registry auth only with its release manifest", () => {
  assert.equal(run(["runtime-artifact.json", "release-manifest.json"]).calls, "");
  assert.match(run(["runtime-artifact.json"]).calls, /^login ghcr\.io /);
});
