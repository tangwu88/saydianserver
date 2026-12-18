type DerNode = { tag: number; start: number; end: number };

function node(bytes: Uint8Array, offset = 0): DerNode {
  const tag = bytes[offset++];
  let length = bytes[offset++];
  if (tag == null || length == null) throw new Error();
  if (length & 128) {
    const count = length & 127;
    if (!count || count > 3 || bytes[offset] === 0) throw new Error();
    length = 0;
    for (let i = 0; i < count; i++) {
      const value = bytes[offset++];
      if (value == null) throw new Error();
      length = length * 256 + value;
    }
    if (length < 128) throw new Error();
  }
  if (offset + length > bytes.length) throw new Error();
  return { tag, start: offset, end: offset + length };
}

function sequence(bytes: Uint8Array): DerNode[] {
  const root = node(bytes);
  if (root.tag !== 48 || root.end !== bytes.length) throw new Error();
  const children: DerNode[] = [];
  for (let offset = root.start; offset < root.end;) {
    const child = node(bytes, offset);
    if (child.end > root.end) throw new Error();
    children.push(child);
    offset = child.end;
  }
  return children;
}

function rsaAlgorithm(bytes: Uint8Array, value: DerNode): boolean {
  if (value.tag !== 48) return false;
  const oid = node(bytes, value.start);
  const rsaOid = [42, 134, 72, 134, 247, 13, 1, 1, 1];
  return (
    oid.tag === 6 &&
    oid.end - oid.start === rsaOid.length &&
    rsaOid.every((byte, index) => bytes[oid.start + index] === byte) &&
    (oid.end === value.end ||
      (oid.end + 2 === value.end &&
        bytes[oid.end] === 5 &&
        bytes[oid.end + 1] === 0))
  );
}

function keyLabel(bytes: Uint8Array): string {
  const parts = sequence(bytes);
  const integers = parts.every(
    (part) =>
      part.tag === 2 && part.end > part.start && !(bytes[part.start]! & 128),
  );
  if (
    parts.length === 9 &&
    integers &&
    parts[0]!.end - parts[0]!.start === 1 &&
    bytes[parts[0]!.start] === 0
  )
    return "RSA PRIVATE KEY";
  if (parts.length === 2 && integers) return "RSA PUBLIC KEY";
  if (
    parts.length === 3 &&
    parts[0]!.tag === 2 &&
    parts[0]!.end - parts[0]!.start === 1 &&
    bytes[parts[0]!.start] === 0 &&
    rsaAlgorithm(bytes, parts[1]!) &&
    parts[2]!.tag === 4 &&
    keyLabel(bytes.subarray(parts[2]!.start, parts[2]!.end)) ===
      "RSA PRIVATE KEY"
  )
    return "PRIVATE KEY";
  if (
    parts.length === 2 &&
    rsaAlgorithm(bytes, parts[0]!) &&
    parts[1]!.tag === 3 &&
    bytes[parts[1]!.start] === 0 &&
    keyLabel(bytes.subarray(parts[1]!.start + 1, parts[1]!.end)) ===
      "RSA PUBLIC KEY"
  )
    return "PUBLIC KEY";
  throw new Error();
}

/** Accept Alipay's copied Base64 body as well as PEM. Never include input in errors. */
export function normalizeAlipayKey(
  input: string,
  kind: "private" | "public",
): string {
  const message =
    kind === "private"
      ? "应用私钥格式不正确，请粘贴完整 RSA 私钥或其 Base64 正文，不能填写公钥或证书。"
      : "支付宝公钥格式不正确，请粘贴完整 RSA 公钥或其 Base64 正文，不能填写私钥；证书需保留完整 PEM。";
  try {
    if (input.length > 32 * 1024) throw new Error();
    const value = input
      .trim()
      .replace(/\\r\\n|\\n|\\r/g, "\n")
      .trim();
    const pem =
      /^-----BEGIN (PRIVATE KEY|RSA PRIVATE KEY|PUBLIC KEY|RSA PUBLIC KEY|CERTIFICATE)-----\s*([\s\S]*?)\s*-----END \1-----$/.exec(
        value,
      );
    const body = (pem ? pem[2]! : value).replace(/\s/g, "");
    if (
      !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
        body,
      ) ||
      !body
    )
      throw new Error();
    const bytes = Uint8Array.from(atob(body), (char) => char.charCodeAt(0));
    if (btoa(String.fromCharCode(...bytes)) !== body) throw new Error();
    let label: string;
    if (pem?.[1] === "CERTIFICATE" && kind === "public") {
      const parts = sequence(bytes);
      if (
        parts.length !== 3 ||
        parts[0]!.tag !== 48 ||
        parts[1]!.tag !== 48 ||
        parts[2]!.tag !== 3
      )
        throw new Error();
      label = "CERTIFICATE"; // The API additionally verifies the X.509 public key.
    } else {
      label = keyLabel(bytes);
      if (
        (pem && pem[1] !== label) ||
        (kind === "private") !== label.includes("PRIVATE")
      )
        throw new Error();
    }
    return `-----BEGIN ${label}-----\n${body.match(/.{1,64}/g)!.join("\n")}\n-----END ${label}-----`;
  } catch {
    throw new Error(message);
  }
}
