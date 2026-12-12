import assert from "node:assert/strict";
import test from "node:test";
import { inputHash, previousDeliveryHash, reuseDockerfile } from "./component-cache.mjs";

const entries = [
  ["pnpm-lock.yaml", Buffer.from("lock")],
  ["apps/api/src/main.ts", Buffer.from("api")],
  ["apps/api/prisma/schema.prisma", Buffer.from("schema")],
  ["apps/admin-web/src/main.ts", Buffer.from("admin")],
];
test("delivery-only changes can reuse verified layers but cannot hide build input changes", () => {
  const workflow = (version, args = "") => [".github/workflows/ci.yml", Buffer.from(
    version + "\n      - uses: docker/build-push-action@v6\n" + args + "      - name: Smoke test the actual runtime images")];
  const before = [...entries, workflow("before")];
  const after = [...entries, workflow("after"),
    ["deploy/scripts/load-runtime-delta.sh", Buffer.from("new")]];
  for (const name of ["api", "worker", "admin"]) {
    const hash = inputHash(name, before);
    assert.notEqual(hash, inputHash(name, after));
    assert.equal(hash, previousDeliveryHash(name, after, before));
    assert.notEqual(hash, previousDeliveryHash(name, [...entries, workflow("after", "changed\n")], before));
    for (const file of ["packages/contracts/src/x.ts", `docker/${name}.Dockerfile`, ".github/actions/setup-runtime-docker/action.yml"]) {
      assert.notEqual(hash, previousDeliveryHash(name, [...after, [file, Buffer.from("x")]], before));
    }
  }
});
test("frontend-only changes preserve backend inputs, while contracts and schema invalidate consumers", () => {
  const changed = entries.map(([path, bytes]) => [path, path.includes("admin-web") ? Buffer.from("new") : bytes]);
  assert.equal(inputHash("api", entries), inputHash("api", changed));
  assert.equal(inputHash("worker", entries), inputHash("worker", changed));
  assert.notEqual(inputHash("admin", entries), inputHash("admin", changed));
  for (const name of ["api", "worker", "admin"]) {
    assert.notEqual(inputHash(name, entries), inputHash(name, [...entries, ["packages/contracts/src/new.ts", Buffer.from("contract")]]));
    assert.notEqual(inputHash(name, entries), inputHash(name, entries.filter(([path]) => path !== "pnpm-lock.yaml")));
  }
  const schema = entries.map(([path, bytes]) => [path, path.endsWith("schema.prisma") ? Buffer.from("new") : bytes]);
  assert.notEqual(inputHash("worker", entries), inputHash("worker", schema));
});
test("cache ignores documentation but invalidates names, content, deletions and build rules", () => {
  assert.equal(inputHash("api", entries), inputHash("api", [...entries, ["docs/note.md", Buffer.from("note")]]));
  assert.notEqual(inputHash("api", entries), inputHash("api", entries.filter(([path]) => !path.endsWith("main.ts"))));
  assert.notEqual(inputHash("api", entries), inputHash("api", [...entries, ["docker/api.Dockerfile", Buffer.from("new")]]));
  assert.equal(inputHash("api", entries), inputHash("api", [...entries].reverse()));
});
test("reuse keeps digest-pinned files and rejects wrong fingerprint, repository, platform and revision", () => {
  const hash = "b".repeat(64), revision = "a".repeat(40);
  const image = { Id: `sha256:${"d".repeat(64)}`, Os: "linux", Architecture: "amd64", Config: { Labels: { "cc.saydian.build-input": hash, "org.opencontainers.image.revision": "c".repeat(40) } }, RepoDigests: [`ghcr.io/tangwu88/saydianserver-api@sha256:${"d".repeat(64)}`] };
  assert.match(reuseDockerfile("api", image, hash, revision), /^FROM .*@sha256:[a-f0-9]{64}\nLABEL/);
  assert.throws(() => reuseDockerfile("api", image, "f".repeat(64), revision));
  assert.throws(() => reuseDockerfile("worker", image, hash, revision));
  assert.throws(() => reuseDockerfile("api", { ...image, Architecture: "arm64" }, hash, revision));
  assert.throws(() => reuseDockerfile("api", { ...image, Id: `sha256:${"e".repeat(64)}` }, hash, revision));
  assert.throws(() => reuseDockerfile("api", image, hash, "latest"));
});

test("brand partner frontend invalidates its static image and keeps backend caches", () => {
  const changed = [...entries, ["apps/vip-web/src/views/Products.vue", Buffer.from("vip")]];
  assert.notEqual(inputHash("admin", entries), inputHash("admin", changed));
  assert.equal(inputHash("api", entries), inputHash("api", changed));
  assert.equal(inputHash("worker", entries), inputHash("worker", changed));
});

test("health shared packages invalidate only their runtime consumers", () => {
  const entries = [["README.md", Buffer.from("base")]];
  for (const name of ["api", "worker"]) assert.notEqual(inputHash(name, entries), inputHash(name, [...entries, ["packages/health-domain/src/policy.ts", Buffer.from("policy")]]));
  assert.notEqual(inputHash("admin", entries), inputHash("admin", [...entries, ["packages/health-screen-ui/src/HealthScreen.vue", Buffer.from("screen")]]));
});
