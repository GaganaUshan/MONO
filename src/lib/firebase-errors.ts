export function formatFirebaseError(reason: unknown): string {
  if (!(reason instanceof Error)) {
    return "Something went wrong. Please try again.";
  }

  const code = (reason as { code?: string }).code || "";
  const msg = reason.message || "";

  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "Incorrect email or password. Please check your details and try again.";
  }
  if (code === "auth/email-already-in-use") {
    return "An account with this email already exists. Try signing in instead.";
  }
  if (code === "auth/weak-password") {
    return "Please choose a stronger password (at least 8 characters).";
  }
  if (code === "auth/invalid-email") {
    return "Please enter a valid email address.";
  }
  if (code === "auth/too-many-requests") {
    return "Too many attempts right now. Please wait a moment and try again.";
  }
  if (code === "auth/network-request-failed") {
    return "Network connection error. Check your internet and try again.";
  }
  if (code === "permission-denied" || msg.includes("Missing or insufficient permissions")) {
    return "Firestore permissions blocked this action. Make sure firestore.rules are published in your Firebase console.";
  }
  if (code === "unavailable") {
    return "Service temporarily unavailable. Please try again in a moment.";
  }

  return msg.replace(/^Firebase:\s*/i, "").replace(/\s*\(auth\/[^)]+\)\.?$/, "") || "Something went wrong.";
}

