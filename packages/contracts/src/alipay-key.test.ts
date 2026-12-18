import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
} from "node:crypto";
import { describe, expect, it } from "vitest";
import { normalizeAlipayKey } from "./alipay-key";

// Ephemeral test material only; no real merchant credentials are fixtures.
const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
const forms = [
  [
    "private",
    pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
  ],
  [
    "private",
    pair.privateKey.export({ type: "pkcs1", format: "pem" }).toString(),
  ],
  ["public", pair.publicKey.export({ type: "spki", format: "pem" }).toString()],
  [
    "public",
    pair.publicKey.export({ type: "pkcs1", format: "pem" }).toString(),
  ],
] as const;
function body(pem: string): string {
  return pem.replace(/-----[^\n]+-----/g, "").replace(/\s/g, "");
}

describe("Alipay copied key material", () => {
  it.each(forms)(
    "normalizes %s key bodies without changing the RSA key (%#)",
    (kind, pem) => {
      const raw = body(pem);
      for (const value of [
        raw,
        ` \n${raw.match(/.{1,71}/g)!.join(" \r\n")}\t`,
        pem,
        pem.replace(/\n/g, "\\n"),
        pem.replace(/\n/g, "\\r\\n"),
      ]) {
        const normalized = normalizeAlipayKey(value, kind);
        const parsed =
          kind === "private"
            ? createPrivateKey(normalized)
            : createPublicKey(normalized);
        expect(
          parsed.export({
            type: kind === "private" ? "pkcs8" : "spki",
            format: "der",
          }),
        ).toEqual(
          (kind === "private" ? pair.privateKey : pair.publicKey).export({
            type: kind === "private" ? "pkcs8" : "spki",
            format: "der",
          }),
        );
        expect(normalizeAlipayKey(normalized, kind)).toBe(normalized);
      }
    },
  );
  it("keeps signing and verification usable after both bodies are pasted", () => {
    const privatePem = normalizeAlipayKey(body(forms[0][1]), "private");
    const publicPem = normalizeAlipayKey(body(forms[2][1]), "public");
    const signature = sign(
      "RSA-SHA256",
      Buffer.from("synthetic-payment"),
      privatePem,
    );
    expect(
      verify(
        "RSA-SHA256",
        Buffer.from("synthetic-payment"),
        publicPem,
        signature,
      ),
    ).toBe(true);
  });
  it.each(forms)(
    "rejects %s material in the opposite field (%#)",
    (kind, pem) => {
      for (const value of [pem, body(pem)])
        expect(() =>
          normalizeAlipayKey(value, kind === "private" ? "public" : "private"),
        ).toThrow("不能");
    },
  );
  it("rejects damaged, concatenated, mismatched and non-RSA material without echoing input", () => {
    const ec = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const raw = body(forms[0][1]);
    const invalid = [
      "",
      "synthetic-secret-do-not-echo",
      raw.slice(0, -4),
      raw + "AAAA",
      raw + raw,
      raw.slice(0, 20) + "!" + raw.slice(21),
      forms[0][1].replace("END PRIVATE KEY", "END RSA PRIVATE KEY"),
      forms[0][1].replaceAll("PRIVATE KEY", "RSA PRIVATE KEY"),
      ec.privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
      "A".repeat(33 * 1024),
    ];
    for (const value of invalid) {
      try {
        normalizeAlipayKey(value, "private");
        throw new Error("accepted invalid key");
      } catch (error) {
        expect((error as Error).message).toContain("应用私钥格式不正确");
        expect((error as Error).message).not.toContain(
          "synthetic-secret-do-not-echo",
        );
      }
    }
  });
});
