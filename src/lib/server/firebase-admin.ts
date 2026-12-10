import crypto from "crypto";
import { getServerEnvStatus } from "./env";

let cachedCerts: { certs: Record<string, string>; expiresAt: number } | null = null;
let cachedAdminToken: { token: string; expiresAt: number } | null = null;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  if (cachedCerts && Date.now() < cachedCerts.expiresAt) {
    return cachedCerts.certs;
  }

  const res = await fetch(
    "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com",
    { cache: "no-store" }
  );
  if (!res.ok) {
    throw new Error("Unable to fetch Firebase verification certificates.");
  }

  const certs = (await res.json()) as Record<string, string>;
  const cc = res.headers.get("cache-control") || "";
  const match = cc.match(/max-age=(\d+)/);
  const maxAgeSec = match ? Number(match[1]) : 3600;
  cachedCerts = { certs, expiresAt: Date.now() + maxAgeSec * 1000 };
  return certs;
}

export async function verifyFirebaseIdToken(
  authHeader: string | null
): Promise<{ uid: string; email: string | null }> {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new Error("Missing authentication token.");
  }

  const idToken = authHeader.slice("Bearer ".length).trim();
  const segments = idToken.split(".");
  if (segments.length !== 3) {
    throw new Error("Invalid Firebase ID token format.");
  }

  const [headerB64, payloadB64, sigB64] = segments;
  const header = JSON.parse(
    Buffer.from(headerB64, "base64url").toString("utf8")
  ) as { alg?: string; kid?: string };
  const payload = JSON.parse(
    Buffer.from(payloadB64, "base64url").toString("utf8")
  ) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    email?: string;
  };

  const { projectId } = getServerEnvStatus();
  if (!projectId) {
    throw new Error("NEXT_PUBLIC_FIREBASE_PROJECT_ID is not configured.");
  }

  if (header.alg !== "RS256" || !header.kid) {
    throw new Error("Unsupported token signing algorithm.");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (
    payload.aud !== projectId ||
    payload.iss !== `https://securetoken.google.com/${projectId}` ||
    !payload.sub ||
    !payload.exp ||
    payload.exp <= nowSec
  ) {
    throw new Error("Firebase session expired or invalid. Please sign in again.");
  }

  const certs = await getFirebasePublicCerts();
  const cert = certs[header.kid];
  if (!cert) {
    throw new Error("Unknown Firebase token signing key.");
  }

  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  const valid = verifier.verify(cert, Buffer.from(sigB64, "base64url"));
  if (!valid) {
    throw new Error("Invalid Firebase ID token signature.");
  }

  return { uid: payload.sub, email: payload.email || null };
}

export async function getAdminAccessToken(): Promise<string> {
  if (cachedAdminToken && Date.now() < cachedAdminToken.expiresAt) {
    return cachedAdminToken.token;
  }

  const env = getServerEnvStatus();
  if (!env.firebaseAdminEmail || !env.firebaseAdminPrivateKey) {
    throw new Error("Firebase Admin credentials are not configured.");
  }

  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(
    JSON.stringify({ alg: "RS256", typ: "JWT" })
  ).toString("base64url");
  const claims = Buffer.from(
    JSON.stringify({
      iss: env.firebaseAdminEmail,
      scope:
        "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    })
  ).toString("base64url");

  const signer = crypto.createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const signature = signer
    .sign(env.firebaseAdminPrivateKey)
    .toString("base64url");

  const assertion = `${header}.${claims}.${signature}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Firebase Admin token exchange failed: ${text}`);
  }

  const data = (await res.json()) as {
    access_token: string;
    expires_in: number;
  };
  cachedAdminToken = {
    token: data.access_token,
    expiresAt: Date.now() + Math.max(60, data.expires_in - 120) * 1000,
  };
  return data.access_token;
}

type FsValue =
  | { stringValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { nullValue: null }
  | { timestampValue: string }
  | { arrayValue: { values?: FsValue[] } }
  | { mapValue: { fields?: Record<string, FsValue> } };

function toFsValue(val: unknown): FsValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "string") return { stringValue: val };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    return Number.isInteger(val)
      ? { integerValue: String(val) }
      : { doubleValue: val };
  }
  if (val instanceof Date) return { timestampValue: val.toISOString() };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(toFsValue) } };
  }
  if (typeof val === "object") {
    const fields: Record<string, FsValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) fields[k] = toFsValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFsValue(val: FsValue): unknown {
  if ("stringValue" in val) return val.stringValue;
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return val.doubleValue;
  if ("booleanValue" in val) return val.booleanValue;
  if ("nullValue" in val) return null;
  if ("timestampValue" in val) return val.timestampValue;
  if ("arrayValue" in val) {
    return (val.arrayValue.values || []).map(fromFsValue);
  }
  if ("mapValue" in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) {
      out[k] = fromFsValue(v);
    }
    return out;
  }
  return null;
}

function docBaseUrl(docPath: string): string {
  const { projectId } = getServerEnvStatus();
  const clean = docPath.replace(/^\/+/, "");
  return `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${clean}`;
}

export async function fsGetDoc<T extends Record<string, unknown>>(
  docPath: string
): Promise<(T & { id: string }) | null> {
  const token = await getAdminAccessToken();
  const res = await fetch(docBaseUrl(docPath), {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore read failed (${res.status}): ${await res.text()}`);
  }
  const json = (await res.json()) as {
    name: string;
    fields?: Record<string, FsValue>;
  };
  const out: Record<string, unknown> = {
    id: json.name.split("/").pop() || "",
  };
  for (const [k, v] of Object.entries(json.fields || {})) {
    out[k] = fromFsValue(v);
  }
  return out as T & { id: string };
}

export async function fsSetDoc(
  docPath: string,
  data: Record<string, unknown>
): Promise<void> {
  const token = await getAdminAccessToken();
  const fields: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) fields[k] = toFsValue(v);
  }
  const res = await fetch(docBaseUrl(docPath), {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) {
    throw new Error(`Firestore write failed (${res.status}): ${await res.text()}`);
  }
}

export async function fsPatchFields(
  docPath: string,
  data: Record<string, unknown>
): Promise<void> {
  const token = await getAdminAccessToken();
  const fields: Record<string, FsValue> = {};
  const maskParams = new URLSearchParams();
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) {
      fields[k] = toFsValue(v);
      maskParams.append("updateMask.fieldPaths", k);
    }
  }
  const url = `${docBaseUrl(docPath)}?${maskParams.toString()}`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) {
    throw new Error(`Firestore patch failed (${res.status}): ${await res.text()}`);
  }
}

export async function fsCreateDoc(
  collectionPath: string,
  data: Record<string, unknown>
): Promise<string> {
  const token = await getAdminAccessToken();
  const fields: Record<string, FsValue> = {};
  for (const [k, v] of Object.entries(data)) {
    if (v !== undefined) fields[k] = toFsValue(v);
  }
  const res = await fetch(docBaseUrl(collectionPath), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ fields }),
  });
  if (!res.ok) {
    throw new Error(`Firestore create failed (${res.status}): ${await res.text()}`);
  }
  const json = (await res.json()) as { name: string };
  return json.name.split("/").pop() || "";
}

export async function fsDeleteDoc(docPath: string): Promise<void> {
  const token = await getAdminAccessToken();
  const res = await fetch(docBaseUrl(docPath), {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 404) return;
  if (!res.ok) {
    throw new Error(`Firestore delete failed (${res.status}): ${await res.text()}`);
  }
}

export async function fsListCollection<T extends Record<string, unknown>>(
  collectionPath: string
): Promise<Array<T & { id: string }>> {
  const token = await getAdminAccessToken();
  const res = await fetch(`${docBaseUrl(collectionPath)}?pageSize=250`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (res.status === 404) return [];
  if (!res.ok) {
    throw new Error(`Firestore list failed (${res.status}): ${await res.text()}`);
  }
  const json = (await res.json()) as {
    documents?: Array<{ name: string; fields?: Record<string, FsValue> }>;
  };
  return (json.documents || []).map((doc) => {
    const out: Record<string, unknown> = {
      id: doc.name.split("/").pop() || "",
    };
    for (const [k, v] of Object.entries(doc.fields || {})) {
      out[k] = fromFsValue(v);
    }
    return out as T & { id: string };
  });
}

