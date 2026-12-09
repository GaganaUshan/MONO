export interface ServerEnvStatus {
  configured: boolean;
  missingEnv: string[];
  projectId: string;
  appUrl: string;
  googleClientId: string;
  googleClientSecret: string;
  firebaseAdminEmail: string;
  firebaseAdminPrivateKey: string;
  encryptionSecret: string;
}

export function resolveAppUrl(requestOrigin?: string): string {
  if (requestOrigin && /^https?:\/\//i.test(requestOrigin)) {
    return requestOrigin.replace(/\/+$/, "");
  }
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  }
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`.replace(
      /\/+$/,
      ""
    );
  }
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`.replace(/\/+$/, "");
  }
  return "http://localhost:3000";
}

export function getServerEnvStatus(requestOrigin?: string): ServerEnvStatus {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "";
  const appUrl = resolveAppUrl(requestOrigin);
  const googleClientId = process.env.GOOGLE_CLIENT_ID || "";
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET || "";
  const firebaseAdminEmail = process.env.FIREBASE_ADMIN_CLIENT_EMAIL || "";
  const firebaseAdminPrivateKey = (
    process.env.FIREBASE_ADMIN_PRIVATE_KEY || ""
  ).replace(/\\n/g, "\n");
  const encryptionSecret = process.env.OAUTH_ENCRYPTION_KEY || "";

  const missingEnv: string[] = [];
  if (!projectId) missingEnv.push("NEXT_PUBLIC_FIREBASE_PROJECT_ID");
  if (!googleClientId) missingEnv.push("GOOGLE_CLIENT_ID");
  if (!googleClientSecret) missingEnv.push("GOOGLE_CLIENT_SECRET");
  if (!firebaseAdminEmail) missingEnv.push("FIREBASE_ADMIN_CLIENT_EMAIL");
  if (!firebaseAdminPrivateKey) missingEnv.push("FIREBASE_ADMIN_PRIVATE_KEY");
  if (!encryptionSecret || encryptionSecret.length < 16) {
    missingEnv.push("OAUTH_ENCRYPTION_KEY");
  }

  return {
    configured: missingEnv.length === 0,
    missingEnv,
    projectId,
    appUrl,
    googleClientId,
    googleClientSecret,
    firebaseAdminEmail,
    firebaseAdminPrivateKey,
    encryptionSecret,
  };
}
