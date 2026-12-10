import crypto from "crypto";

function deriveAesKey(secret: string): Buffer {
  return crypto.createHash("sha256").update(secret, "utf8").digest();
}

export function encryptJson(payload: unknown, secret: string): string {
  const key = deriveAesKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptJson<T>(token: string, secret: string): T {
  const parts = token.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted payload format.");
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = deriveAesKey(secret);
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivB64, "base64url")
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64url")),
    decipher.final(),
  ]);
  return JSON.parse(decrypted.toString("utf8")) as T;
}

export interface SignedStatePayload {
  uid: string;
  spaceId?: string | null;
  nonce: string;
  iat: number;
}

export function signOAuthState(
  uid: string,
  secret: string,
  spaceId?: string | null
): string {
  const payload: SignedStatePayload = {
    uid,
    spaceId: spaceId || null,
    nonce: crypto.randomBytes(16).toString("hex"),
    iat: Date.now(),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyOAuthState(
  state: string,
  secret: string,
  maxAgeMs = 15 * 60 * 1000
): SignedStatePayload {
  const [encoded, sig] = state.split(".");
  if (!encoded || !sig) {
    throw new Error("Malformed OAuth state.");
  }
  const expected = crypto
    .createHmac("sha256", secret)
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    throw new Error("Invalid OAuth state signature.");
  }

  const parsed = JSON.parse(
    Buffer.from(encoded, "base64url").toString("utf8")
  ) as SignedStatePayload;

  if (!parsed.uid || Date.now() - parsed.iat > maxAgeMs) {
    throw new Error("OAuth state expired. Please try connecting again.");
  }
  return parsed;
}

