"use client";

import { MonoLogo } from "./mono-logo";

interface LoadingScreenProps {
  label?: string;
}

export function LoadingScreen({
  label = "Initializing MONO System…",
}: LoadingScreenProps) {
  return (
    <main className="loading-shell" role="status" aria-live="polite">
      <div className="loading-grid-bg" aria-hidden="true" />
      <div className="loading-radial-glow" aria-hidden="true" />

      <div className="loading-stage">
        <div className="loading-orbit-wrap">
          <div className="loading-orbit loading-orbit-outer" aria-hidden="true" />
          <div className="loading-orbit loading-orbit-inner" aria-hidden="true" />
          <div className="loading-scan-beam" aria-hidden="true" />
          <MonoLogo size={164} animated />
        </div>

        <div className="loading-meta">
          <div className="loading-wordmark">MONO</div>
          <div className="loading-progress-bar" aria-hidden="true">
            <span className="loading-progress-runner" />
          </div>
          <p className="loading-caption">{label}</p>
        </div>
      </div>
    </main>
  );
}

