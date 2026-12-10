"use client";

import { type User } from "firebase/auth";
import { deleteToken, getToken } from "firebase/messaging";
import { getBrowserMessaging } from "./firebase";

const TOKEN_STORAGE_KEY = "mono_fcm_token";

export type PushSupportState =
  | "supported"
  | "ios_needs_homescreen"
  | "unsupported";

export function detectPushSupport(): PushSupportState {
  if (typeof window === "undefined") return "unsupported";

  const ua = window.navigator.userAgent;
  const isIos =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const isStandalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone ===
      true;

  if (isIos && !isStandalone) {
    return "ios_needs_homescreen";
  }

  if (!("Notification" in window) || !("serviceWorker" in navigator)) {
    return "unsupported";
  }

  return "supported";
}

export async function enablePushForDevice(user: User): Promise<string> {
  const support = detectPushSupport();
  if (support === "ios_needs_homescreen") {
    throw new Error(
      'On iPhone/iPad, tap Share → "Add to Home Screen" and open MONO from the Home Screen icon first.'
    );
  }
  if (support !== "supported") {
    throw new Error("Push notifications are not supported in this browser.");
  }

  const vapidKey = process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY;
  if (!vapidKey) {
    throw new Error("Push notification VAPID key is not configured.");
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    throw new Error(
      "Notification permission was denied. Enable notifications in your browser/site settings."
    );
  }

  const messaging = await getBrowserMessaging();
  if (!messaging) {
    throw new Error("Firebase Messaging is not supported on this device.");
  }

  const registration = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;

  const fcmToken = await getToken(messaging, {
    vapidKey,
    serviceWorkerRegistration: registration,
  });

  if (!fcmToken) {
    throw new Error("Could not obtain a push token for this device.");
  }

  const idToken = await user.getIdToken();
  const res = await fetch("/api/notifications/subscribe", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      token: fcmToken,
      userAgent: navigator.userAgent.slice(0, 180),
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || "Failed to save push subscription.");
  }

  try {
    localStorage.setItem(TOKEN_STORAGE_KEY, fcmToken);
  } catch {
    // Ignore
  }

  return fcmToken;
}

export async function disablePushForDevice(user: User): Promise<void> {
  let storedToken = "";
  try {
    storedToken = localStorage.getItem(TOKEN_STORAGE_KEY) || "";
  } catch {
    // Ignore
  }

  const messaging = await getBrowserMessaging().catch(() => null);
  if (messaging) {
    await deleteToken(messaging).catch(() => undefined);
  }

  if (storedToken) {
    const idToken = await user.getIdToken();
    await fetch("/api/notifications/subscribe", {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: storedToken }),
    }).catch(() => undefined);
  }

  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export async function sendTestPush(user: User): Promise<{ sent: number }> {
  const idToken = await user.getIdToken();
  const res = await fetch("/api/notifications/test", {
    method: "POST",
    headers: { Authorization: `Bearer ${idToken}` },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || "Test notification failed.");
  }
  return { sent: data.sent ?? 0 };
}
