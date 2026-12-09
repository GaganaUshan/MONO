"use client";

import { useEffect, useState } from "react";
import { Download, Share, X } from "lucide-react";
import { MonoLogo } from "./mono-logo";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

const DISMISS_KEY = "mono_pwa_install_dismissed_at";
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function PwaInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    // Register Service Worker so Chrome/Android recognizes MONO as installable
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Non-blocking if SW registration fails in private mode
      });
    }

    // Already running as installed app
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone ===
        true;
    if (isStandalone) return;

    // Respect recent dismissal
    try {
      const dismissedAt = Number(localStorage.getItem(DISMISS_KEY) || "0");
      if (dismissedAt && Date.now() - dismissedAt < DISMISS_TTL_MS) {
        return;
      }
    } catch {
      // Ignore storage errors
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setVisible(true);
    };

    const onInstalled = () => {
      setVisible(false);
      setDeferredPrompt(null);
      setShowIosHint(false);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    // Detect iOS Safari (doesn't fire beforeinstallprompt)
    const ua = window.navigator.userAgent;
    const isIos =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isSafari = /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua);

    let iosTimer: ReturnType<typeof setTimeout> | null = null;
    if (isIos && isSafari) {
      iosTimer = setTimeout(() => {
        setShowIosHint(true);
        setVisible(true);
      }, 1800);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      if (iosTimer) clearTimeout(iosTimer);
    };
  }, []);

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Ignore
    }
  };

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setVisible(false);
    } else {
      dismiss();
    }
    setDeferredPrompt(null);
  };

  if (!visible || (!deferredPrompt && !showIosHint)) return null;

  return (
    <aside
      className="pwa-install-banner no-print"
      role="dialog"
      aria-label="Install MONO app"
    >
      <div className="pwa-install-left">
        <div className="pwa-install-icon">
          <MonoLogo size={32} />
        </div>
        <div className="pwa-install-copy">
          <strong>Install MONO</strong>
          {showIosHint && !deferredPrompt ? (
            <span>
              Tap <Share size={12} style={{ display: "inline", verticalAlign: "-2px" }} />{" "}
              Share → <b>Add to Home Screen</b>
            </span>
          ) : (
            <span>Add MONO to your home screen for instant app access.</span>
          )}
        </div>
      </div>

      <div className="pwa-install-actions">
        {deferredPrompt && (
          <button
            type="button"
            className="btn-primary-sm"
            style={{ padding: "7px 12px", fontSize: 12.5 }}
            onClick={handleInstall}
          >
            <Download size={13} />
            Install
          </button>
        )}
        <button
          type="button"
          className="btn-icon"
          onClick={dismiss}
          aria-label="Dismiss install suggestion"
        >
          <X size={15} />
        </button>
      </div>
    </aside>
  );
}
