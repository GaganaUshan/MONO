import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  fsPatchFields,
  verifyFirebaseIdToken,
} from "@/lib/server/firebase-admin";

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);
const MAX_BYTES = 5 * 1024 * 1024; // 5 MB

function getCloudinaryEnv() {
  const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || "").trim();
  const apiKey = (process.env.CLOUDINARY_API_KEY || "").trim();
  const apiSecret = (process.env.CLOUDINARY_API_SECRET || "").trim();
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error("Cloudinary environment variables are not configured.");
  }
  return { cloudName, apiKey, apiSecret };
}

function signCloudinaryParams(
  params: Record<string, string>,
  apiSecret: string
): string {
  const sorted = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join("&");
  return crypto
    .createHash("sha1")
    .update(`${sorted}${apiSecret}`)
    .digest("hex");
}

export async function POST(req: NextRequest) {
  try {
    const { uid } = await verifyFirebaseIdToken(req.headers.get("authorization"));
    const { cloudName, apiKey, apiSecret } = getCloudinaryEnv();

    const formData = await req.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { error: "Please select an image file to upload." },
        { status: 400 }
      );
    }

    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json(
        { error: "Only JPG, PNG, WebP, or GIF images are supported." },
        { status: 400 }
      );
    }

    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Image must be 5 MB or smaller." },
        { status: 400 }
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString("base64");
    const dataUri = `data:${file.type};base64,${base64}`;

    const timestamp = String(Math.floor(Date.now() / 1000));
    const publicId = `mono/avatars/${uid}`;
    const signable: Record<string, string> = {
      invalidate: "true",
      overwrite: "true",
      public_id: publicId,
      timestamp,
    };
    const signature = signCloudinaryParams(signable, apiSecret);

    const uploadBody = new URLSearchParams({
      file: dataUri,
      api_key: apiKey,
      timestamp,
      public_id: publicId,
      overwrite: "true",
      invalidate: "true",
      signature,
    });

    const res = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: uploadBody.toString(),
      }
    );

    const payload = (await res.json()) as {
      public_id?: string;
      version?: number;
      secure_url?: string;
      error?: { message?: string };
    };

    if (!res.ok || !payload.public_id) {
      throw new Error(
        payload.error?.message || "Cloudinary image upload failed."
      );
    }

    // Face-centered, crisp 256x256 optimized delivery URL
    const versionPart = payload.version ? `v${payload.version}/` : "";
    const photoURL = `https://res.cloudinary.com/${cloudName}/image/upload/c_fill,g_face,w_256,h_256,q_auto,f_auto/${versionPart}${payload.public_id}`;

    await fsPatchFields(`users/${uid}`, {
      photoURL,
      updatedAt: new Date(),
    });

    return NextResponse.json({ photoURL });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Avatar upload failed.";
    const status = msg.includes("authentication") || msg.includes("session") ? 401 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { uid } = await verifyFirebaseIdToken(req.headers.get("authorization"));
    const { cloudName, apiKey, apiSecret } = getCloudinaryEnv();

    const timestamp = String(Math.floor(Date.now() / 1000));
    const publicId = `mono/avatars/${uid}`;
    const signature = signCloudinaryParams(
      { invalidate: "true", public_id: publicId, timestamp },
      apiSecret
    );

    const body = new URLSearchParams({
      public_id: publicId,
      api_key: apiKey,
      timestamp,
      invalidate: "true",
      signature,
    });

    await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/destroy`,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      }
    ).catch(() => null);

    await fsPatchFields(`users/${uid}`, {
      photoURL: null,
      updatedAt: new Date(),
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Could not remove avatar.";
    const status = msg.includes("authentication") || msg.includes("session") ? 401 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
