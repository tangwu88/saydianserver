import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { findMissingConsumers } from "./check-client-contracts.mjs";
import { fieldContracts } from "./api-field-contracts.mjs";
import "../deploy/scripts/release-manifest.test.mjs";
import "../deploy/scripts/unified-deployment.test.mjs";
import "../deploy/scripts/deploy-failure.test.mjs";
import "../deploy/scripts/offline-image-transfer.test.mjs";
import "../deploy/scripts/ci-registry-login.test.mjs";
import "../deploy/scripts/runtime-artifact.test.mjs";
import "../deploy/scripts/component-cache.test.mjs";
import { writeWindowsInstallDouble } from "./shell-test-fixture.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const bash = process.env.SAYDIAN_BASH || (process.platform === "win32" ? "C:/Program Files/Git/bin/bash.exe" : "bash");
function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", timeout: 60_000, windowsHide: true });
  return { ...result, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}
test("API reference is complete and up to date", () => {
  const result = run(process.execPath, ["tools/generate-api-reference.mjs", "--check"]);
  assert.equal(result.status, 0, result.output);
});

test("frozen Flutter consumers all have a matching method and normalized path", () => {
  const fixture = JSON.parse(fs.readFileSync(path.join(root, "apps/api/src/legacy/fixtures/flutter-fa79aa3-consumers.json"), "utf8"));
  const catalog = JSON.parse(fs.readFileSync(path.join(root, "docs/api-catalog.json"), "utf8"));
  assert.equal(fixture.clientCommit, "fa79aa3610be25762fc4b5e7245de0f1f86245ef");
  assert.deepEqual(findMissingConsumers(fixture.consumers, catalog.routes), []);
  assert.equal(findMissingConsumers([{ method: "POST", path: "/orders/{orderId}" }], [{ method: "GET", path: "/orders/:id" }]).length, 1);
});

function sampleMatches(value, schema) {
  if (!schema) return true;
  if (schema.oneOf) return schema.oneOf.filter(candidate => sampleMatches(value, candidate)).length === 1;
  if (schema.anyOf) return schema.anyOf.some(candidate => sampleMatches(value, candidate));
  if (schema.enum && !schema.enum.includes(value)) return false;
  if ("const" in schema && schema.const !== value) return false;
  const types = schema.type ? [schema.type].flat() : [];
  if (types.length && !types.some(type => type === "null" ? value === null : type === "integer" ? Number.isSafeInteger(value) : type === "array" ? Array.isArray(value) : type === "object" ? value !== null && typeof value === "object" && !Array.isArray(value) : typeof value === type)) return false;
  if (typeof value === "number" && ((schema.minimum !== undefined && value < schema.minimum) || (schema.maximum !== undefined && value > schema.maximum))) return false;
  if (typeof value === "string" && ((schema.pattern && !new RegExp(schema.pattern).test(value)) || (schema.minLength && value.length < schema.minLength) || (schema.maxLength && value.length > schema.maxLength))) return false;
  if (Array.isArray(value)) return value.every(item => sampleMatches(item, schema.items));
  if (value && typeof value === "object") {
    if ((schema.required ?? []).some(key => !(key in value))) return false;
    return Object.entries(value).every(([key, item]) => sampleMatches(item, schema.properties?.[key]));
  }
  return true;
}

test("all authored request and response samples satisfy the emitted schema vocabulary", () => {
  for (const [key, contract] of Object.entries(fieldContracts)) {
    if (contract.requestExample !== null) assert.ok(sampleMatches(contract.requestExample, contract.requestSchema), `${key}: request sample differs from schema`);
    if (contract.responseExample !== null) assert.ok(sampleMatches(contract.responseExample, contract.responseSchema), `${key}: response sample differs from schema`);
  }
});
test("HTTP fixture registers members only after test OTP verification", () => {
  const fixture = fs.readFileSync(path.join(root, "tools/http-contract-smoke.mjs"), "utf8");
  assert.match(fixture, /\/auth\/sms-code/);
  assert.match(fixture, /\/auth\/register-with-sms/);
  assert.match(fixture, /check\(rejected\.json\.code, 503\)/);
  assert.doesNotMatch(fixture, /const a = \(await request\(v2 \+ "\/auth\/register"/);
});
test("deployment shell syntax and receiver rejection", () => {
  for (const script of ["deploy-ci.sh", "ci-receiver.sh", "install-ci-receiver.sh", "configure-shared-gateway.sh", "send-runtime-artifact.sh", "receive-runtime-artifact.sh"]) {
    const result = run(bash, ["-n", `deploy/scripts/${script}`]);
    assert.equal(result.status, 0, result.output);
  }
  const denied = run(bash, ["deploy/scripts/ci-receiver.sh", "release ../not-a-sha"]);
  assert.notEqual(denied.status, 0);
  assert.match(denied.output, /Only release SHA or status/);
  const receiver = fs.readFileSync(path.join(root, "deploy/scripts/ci-receiver.sh"), "utf8");
  assert.match(receiver, /timeout --signal=TERM --kill-after=5s 600 head -c 10485761/);
});

test("China automatic deploy accepts bounded deltas and keeps manual offline recovery separate", () => {
  const workflow = fs.readFileSync(path.join(root, ".github/workflows/deploy-production.yml"), "utf8");
  assert.doesNotMatch(workflow, /PRODUCTION_IMAGE_TRANSPORT|send-offline-images|export-runtime-images|setup-runtime-docker/);
  assert.match(workflow, /OFFLINE_IMAGES: \$\{\{ inputs\.offline_images \}\}/);
  assert.match(workflow, /if \[\[ "\$OFFLINE_IMAGES" == true \]\]; then\s*\[\[ "\$EVENT_NAME" == workflow_dispatch \]\]/);
  assert.match(workflow, /cancel-in-progress: false/);
  assert.match(workflow, /"\$EVENT_NAME" == push && "\$CN_RUNTIME_DELTA" != false/);
  assert.match(workflow, /sha256sum china-delta\/runtime\.delta\.gz/);
  assert.match(workflow, /runtime\.delta\.gz\)" -le 8388608/);
  assert.match(workflow, /deploy-bundle\.tgz\)" -le 10485760/);
  for (const file of ["tools/build-runtime-delta.sh", "deploy/scripts/load-runtime-delta.sh", "deploy/scripts/deploy-unified.sh"]) {
    const result = run(bash, ["-n", file]);
    assert.equal(result.status, 0, result.output);
  }
  assert.match(workflow, /name: release-\$\{\{ needs\.resolve\.outputs\.revision \}\}/);
  assert.match(workflow, /run-id: \$\{\{ needs\.resolve\.outputs\.build_run_id \}\}/);
  const exportWorkflow = fs.readFileSync(path.join(root, ".github/workflows/export-runtime-images.yml"), "utf8");
  assert.match(exportWorkflow, /timeout-minutes: 60/);
});

test("HTTPS probe and explicit import share the production lock but never restart apps", () => {
  const workflow = fs.readFileSync(path.join(root, ".github/workflows/export-runtime-images.yml"), "utf8");
  assert.match(workflow, /inputs\.existing_artifact_id != ''\) && 'saydianapp-production'/);
  assert.match(workflow, /if: inputs\.existing_artifact_id == ''/);
  assert.match(workflow, /default: probe/);
  const receiver = fs.readFileSync(path.join(root, "deploy/scripts/receive-runtime-artifact.sh"), "utf8");
  assert.match(receiver, /flock -n 9/);
  assert.match(receiver, /--read-only/);
  assert.match(receiver, /--cap-drop ALL/);
  assert.doesNotMatch(receiver, /docker (pull|load|compose)|docker\.sock|deploy-unified/);
  assert.match(receiver, /if \[\[ "\$action" == probe \]\]/);
  assert.match(receiver, /verify-runtime-artifact\.py/);
  assert.match(receiver, /receive-offline-images\.sh/);
});

test("production registry pulls allow the requested 60-minute transfer window", () => {
  const deploy = fs.readFileSync(path.join(root, "deploy/scripts/deploy-unified.sh"), "utf8");
  assert.match(deploy, /deadline=\$\(\(SECONDS \+ 3600\)\)/);
});

test("runtime code and dependencies use separate cached layers without another image build", () => {
  const workflow = fs.readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8");
  assert.equal((workflow.match(/uses: docker\/build-push-action/g) ?? []).length, 3);
  for (const component of ["api", "worker", "admin"]) {
    assert(workflow.includes(`cache-from: type=gha,scope=saydian-${component},version=2,timeout=3m`));
    assert(workflow.includes(`cache-to: type=gha,scope=saydian-${component},version=2,mode=max,ignore-error=true,timeout=3m`));
  }
  for (const component of ["api", "worker"]) {
    const dockerfile = fs.readFileSync(path.join(root, `docker/${component}.Dockerfile`), "utf8");
    assert(dockerfile.includes(`/runtime/${component}/node_modules ./node_modules`));
    assert(dockerfile.includes(`COPY --from=dependencies --chown=node:node /runtime/${component}/node_modules ./node_modules`));
    assert(dockerfile.includes(`COPY --from=build --chown=node:node /workspace/apps/${component}/dist ./dist`));
    const sourceCopy = dockerfile.indexOf(`COPY apps/${component} apps/${component}`);
    assert(sourceCopy > dockerfile.indexOf("FROM dependencies AS build"));
    assert(dockerfile.indexOf(`deploy --prod /runtime/${component}`) < sourceCopy);
    assert(!dockerfile.includes(`/runtime/${component} ./`));
  }
});

test("shared gateway rebuild preserves the marked global routes and selected admin upstream", () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "saydian-gateway-test-"));
  const bin = path.join(temporary, "bin");
  const deployRoot = path.join(temporary, "deploy-root");
  const gatewayConfig = path.join(temporary, "gateway-nginx.conf");
  const dockerLog = path.join(temporary, "docker.log");
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, "docker"), "#!/bin/sh\nprintf '%s\\n' \"$*\" >> \"$DOCKER_LOG\"\n");
  fs.writeFileSync(path.join(bin, "certbot"), "#!/bin/sh\nexit 0\n");
  fs.writeFileSync(path.join(bin, "install"), "#!/bin/sh\nfor target do :; done\nmkdir -p \"$target\"\n");
  fs.chmodSync(path.join(bin, "docker"), 0o755);
  fs.chmodSync(path.join(bin, "certbot"), 0o755);
  fs.chmodSync(path.join(bin, "install"), 0o755);
  fs.writeFileSync(gatewayConfig, `# unrelated gateway config
# BEGIN SAYDIAN APP HTTP app.saydian.cn
old http block
# END SAYDIAN APP HTTP app.saydian.cn
# BEGIN SAYDIAN APP HTTPS app.saydian.cn
server {
  location /admin/ {
    proxy_pass http://global-admin:8080;
  }
  # BEGIN SAYDIAN GLOBAL ROUTES
  location = /global/health { proxy_pass http://global-api:8080/health/ready; }
  location = /global/saidian-mall { return 308 /global/saidian-mall/; }
  location ^~ /global/ { return 404; }
  # END SAYDIAN GLOBAL ROUTES
  location / { proxy_pass http://old-api; }
}
# END SAYDIAN APP HTTPS app.saydian.cn
`);
  const shellBin = process.platform === "win32"
    ? `/${bin[0].toLowerCase()}${bin.slice(2).replaceAll("\\", "/")}`
    : bin;
  const result = spawnSync(bash, ["-c", `PATH='${shellBin}':\"$PATH\"; export PATH; exec bash deploy/scripts/configure-shared-gateway.sh`], {
    cwd: root,
    encoding: "utf8",
    timeout: 60_000,
    windowsHide: true,
    env: {
      ...process.env,
      APP_DOMAIN: "app.saydian.cn",
      DEPLOY_ROOT: deployRoot,
      DEPLOY_SOURCE_DIR: path.join(root, "deploy"),
      GATEWAY_CONTAINER: "saydian-gateway-1",
      GATEWAY_CONFIG_PATH: gatewayConfig,
      DOCKER_LOG: dockerLog,
    },
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  assert.equal(result.status, 0, output);
  const configured = fs.readFileSync(gatewayConfig, "utf8");
  assert.equal(configured.match(/# BEGIN SAYDIAN GLOBAL ROUTES/g)?.length, 1);
  assert.equal(configured.match(/location = \/global\/health/g)?.length, 1);
  assert.equal(configured.match(/location = \/global\/saidian-mall/g)?.length, 1);
  assert.equal(configured.match(/location \^~ \/global\/wechat\/sayring\//g)?.length, 1);
  assert.match(configured, /location \^~ \/global\/ \{ return 404; \}/);
  assert.match(configured, /location \/admin\/ \{\s+proxy_pass http:\/\/global-admin:8080;/);
  assert.doesNotMatch(configured, /__SAYDIAN_GLOBAL_ROUTES__/);
  assert.match(configured, /proxy_pass http:\/\/saydianapp-api:8080/);
  const dockerCalls = fs.readFileSync(dockerLog, "utf8");
  assert.match(dockerCalls, /exec saydian-gateway-1 nginx -t/);
  assert.match(dockerCalls, /exec saydian-gateway-1 nginx -s reload/);
  fs.rmSync(temporary, { recursive: true, force: true });
});

test("Say Ring Universal Link fallback is narrow, static and does not log OAuth query strings", () => {
  const gateway = fs.readFileSync(path.join(root, "deploy/nginx/app-https.conf.template"), "utf8");
  const fallback = gateway.match(/location \^~ \/global\/wechat\/sayring\/ \{([^}]+)\}/)?.[1];
  assert.ok(fallback, "missing the dedicated Say Ring fallback route");
  assert.match(fallback, /access_log off;/);
  assert.match(fallback, /default_type "text\/html; charset=utf-8";/);
  assert.match(fallback, /add_header Cache-Control "no-store" always;/);
  assert.match(fallback, /add_header Referrer-Policy "no-referrer" always;/);
  assert.match(fallback, /add_header Content-Security-Policy "default-src 'none';/);
  assert.match(fallback, /return 200 '<!doctype html>/);
  assert.doesNotMatch(fallback, /proxy_pass|rewrite|\$|<script|https?:\/\//);
  assert.doesNotMatch(gateway, /location \^~ \/global\/ \{/);
  assert.equal(gateway.match(/__SAYDIAN_GLOBAL_ROUTES__/g)?.length, 1);
});

test("admin upstream switch changes only the unique managed block and validates before reload", () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "saydian-admin-upstream-test-"));
  const bin = path.join(temporary, "bin");
  const gatewayConfig = path.join(temporary, "gateway-nginx.conf");
  const backupDir = path.join(temporary, "backups");
  const dockerLog = path.join(temporary, "docker.log");
  fs.mkdirSync(bin);
  writeWindowsInstallDouble(bin);
  fs.writeFileSync(path.join(bin, "docker"), "#!/bin/sh\nprintf '%s\\n' \"$*\" >> \"$DOCKER_LOG\"\n");
  fs.chmodSync(path.join(bin, "docker"), 0o755);
  fs.writeFileSync(gatewayConfig, `server {
  location /admin/ {
    proxy_pass http://saydianapp-admin:8080;
  }
  location /down/ {
    proxy_pass http://saydianapp-admin:8080;
  }
}\n`);
  const shellBin = process.platform === "win32"
    ? `/${bin[0].toLowerCase()}${bin.slice(2).replaceAll("\\", "/")}`
    : bin;
  const result = spawnSync(bash, ["-c", `PATH='${shellBin}':\"$PATH\"; export PATH; exec sh deploy/scripts/switch-admin-upstream.sh`], {
    cwd: root,
    encoding: "utf8",
    timeout: 60_000,
    windowsHide: true,
    env: {
      ...process.env,
      ADMIN_UPSTREAM: "global-admin",
      GATEWAY_CONTAINER: "saydian-gateway-1",
      GATEWAY_CONFIG_PATH: gatewayConfig,
      GATEWAY_BACKUP_DIR: backupDir,
      DOCKER_LOG: dockerLog,
    },
  });
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  assert.equal(result.status, 0, output);
  const configured = fs.readFileSync(gatewayConfig, "utf8");
  assert.match(configured, /location \/admin\/ \{\s+proxy_pass http:\/\/global-admin:8080;/);
  assert.match(configured, /location \/down\/ \{\s+proxy_pass http:\/\/saydianapp-admin:8080;/);
  const dockerCalls = fs.readFileSync(dockerLog, "utf8");
  assert.match(dockerCalls, /exec saydian-gateway-1 nginx -t/);
  assert.match(dockerCalls, /exec saydian-gateway-1 nginx -s reload/);
  assert.equal(fs.readdirSync(backupDir).length, 1);
  fs.rmSync(temporary, { recursive: true, force: true });
});
test("production Redis expands the configured password in its container shell", () => {
  const compose = fs.readFileSync(path.join(root, "deploy/compose.production.yaml"), "utf8");
  assert.match(compose, /--requirepass \\"\$\$REDIS_PASSWORD\\"/);
  assert.match(compose, /redis-cli -a \\"\$\$REDIS_PASSWORD\\" ping/);
  assert.doesNotMatch(compose, /'\$\$REDIS_PASSWORD'/);
});
test("one CI build supplies the deploy job and reviewed migration gate", () => {
  const script = fs.readFileSync(path.join(root, "deploy/scripts/deploy-unified.sh"), "utf8");
  assert.match(script, /prisma migrate deploy/);
  assert.match(script, /unified-preflight.mjs/);
  assert.doesNotMatch(script, /MAINTENANCE_READ_ONLY=false|compose down|docker.*prune|docker build|prisma.*seed/);
  assert.match(script, /trap 'rollback "\$\?" "\$LINENO"' ERR/);
  assert.match(script, /SECONDS \+ 3600/);
  assert.match(script, /--pull never/);
  assert.match(script, /sha256sum/);
  assert.match(script, /flock -n 9/);
  const workflow = fs.readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8");
  assert.equal(workflow.match(/docker\/build-push-action@v6/g)?.length, 3);
  assert.match(workflow, /needs: verify/);
  assert.match(workflow, /AUTO_DEPLOY_ENABLED == 'true'/);
  const usDeploy = workflow.split('  auto-deploy-us:')[1];
  assert.ok(usDeploy.includes("!contains(github.event.head_commit.message, '[deploy cn only]')"));
  assert.ok(!workflow.split('  auto-deploy-us:')[0].includes('[deploy cn only]'));
  const production = fs.readFileSync(path.join(root, ".github/workflows/deploy-production.yml"), "utf8");
  assert.match(production, /cancel-in-progress: false/);
  assert.match(production, /actions\/download-artifact@v4/);
  assert.match(production, /first_cutover:/);
  assert.doesNotMatch(production, /build-push-action|docker build|global_revision|package_only/);
  assert.match(production, /select\(\.name == "verify" and \.conclusion == "success"\)/);
});

test("download page stays public, immutable and outside Git artifacts", () => {
  const adminNginx = fs.readFileSync(path.join(root, "docker/admin-nginx.conf"), "utf8");
  const gateway = fs.readFileSync(path.join(root, "deploy/nginx/app-https.conf.template"), "utf8");
  const caddy = fs.readFileSync(path.join(root, "deploy/Caddyfile"), "utf8");
  const compose = fs.readFileSync(path.join(root, "deploy/compose.production.yaml"), "utf8");
  const configure = fs.readFileSync(path.join(root, "deploy/scripts/configure-shared-gateway.sh"), "utf8");
  assert.match(adminNginx, /location = \/down/);
  assert.match(adminNginx, /location = \/say-ring\/privacy/);
  assert.match(adminNginx, /location = \/say-ring\/terms/);
  assert.match(adminNginx, /location \/down\/files\//);
  assert.match(adminNginx, /max-age=31536000, immutable/);
  assert.match(gateway, /location = \/down/);
  assert.match(gateway, /location = \/say-ring\/privacy/);
  assert.match(gateway, /location = \/say-ring\/terms/);
  assert.match(gateway, /__SAYDIAN_GLOBAL_ROUTES__/);
  assert.match(caddy, /handle \/down/);
  assert.match(compose, /\.\/downloads:\/usr\/share\/nginx\/html\/down\/files:ro/);
  assert.match(configure, /awk/);
  assert.match(configure, /BEGIN SAYDIAN GLOBAL ROUTES/);
  assert.match(configure, /preserved_global_routes/);
  assert.doesNotMatch(configure, /grep -Fq "\$marker"/);
});

test("safe Git workflow: fast-forward, dirty resume and remote divergence", () => {
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "saydian-git-test-"));
  function git(args, cwd) {
    const result = run("git", args, cwd);
    assert.equal(result.status, 0, result.output);
    return result.stdout.trim();
  }
  const remote = path.join(temporary, "origin.git");
  const repo = path.join(temporary, "work");
  const peer = path.join(temporary, "peer");
  const start = ["-NoProfile", "-NonInteractive", "-File", path.join(root, "tools/Start-Change.ps1"), "-RepositoryPath", repo, "-ExpectedRemote", remote];
  try {
    fs.mkdirSync(repo);
    git(["init", "--bare", "--initial-branch=main", remote], temporary);
    git(["init", "--initial-branch=main"], repo);
    for (const [key, value] of [["user.name", "CI Fixture"], ["user.email", "fixture@example.invalid"]]) git(["config", key, value], repo);
    fs.writeFileSync(path.join(repo, "fixture.txt"), "initial\n");
    git(["add", "fixture.txt"], repo);
    git(["commit", "-m", "fixture"], repo);
    git(["remote", "add", "origin", remote], repo);
    git(["push", "-u", "origin", "main"], repo);
    let result = run("pwsh", start);
    assert.equal(result.status, 0, result.output);
    fs.writeFileSync(path.join(repo, "fixture.txt"), "user modification\n");
    result = run("pwsh", start);
    assert.notEqual(result.status, 0);
    assert.match(result.output, /Uncommitted changes retained/);
    result = run("pwsh", [...start, "-Resume"]);
    assert.equal(result.status, 0, result.output);
    const publish = run("pwsh", ["-NoProfile", "-NonInteractive", "-File", path.join(root, "tools/Publish-Change.ps1"), "-RepositoryPath", repo, "-Message", "test", "-Files", "fixture.txt"]);
    assert.notEqual(publish.status, 0);
    assert.match(publish.output, /implementation log/);
    assert.equal(git(["diff", "--cached", "--name-only"], repo), "");
    git(["clone", remote, peer], temporary);
    for (const [key, value] of [["user.name", "CI Fixture"], ["user.email", "fixture@example.invalid"]]) git(["config", key, value], peer);
    fs.writeFileSync(path.join(peer, "peer.txt"), "remote change\n");
    git(["add", "peer.txt"], peer);
    git(["commit", "-m", "remote fixture"], peer);
    git(["push", "origin", "main"], peer);
    result = run("pwsh", [...start, "-Resume"]);
    assert.notEqual(result.status, 0);
    assert.equal(fs.readFileSync(path.join(repo, "fixture.txt"), "utf8"), "user modification\n");
    // Only discard our isolated test edit, never a user's checkout.
    fs.writeFileSync(path.join(repo, "fixture.txt"), "initial\n");
    result = run("pwsh", start);
    assert.equal(result.status, 0, result.output);
    assert.equal(git(["rev-parse", "HEAD"], repo), git(["rev-parse", "origin/main"], repo));
    assert.equal(fs.readFileSync(path.join(repo, "peer.txt"), "utf8").replace(/\r\n/g, "\n"), "remote change\n");
  } finally {
    if (path.dirname(temporary) === path.resolve(os.tmpdir()) && path.basename(temporary).startsWith("saydian-git-test-")) fs.rmSync(temporary, { recursive: true, force: true });
  }
});
