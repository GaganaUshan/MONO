"use client";

import { Compass, Heart, PartyPopper, Sparkles, Wallet, X } from "lucide-react";

interface UpdateAnnouncementModalProps {
  onDismiss: () => void;
  onExploreFinance: () => void;
}

export function UpdateAnnouncementModal({
  onDismiss,
  onExploreFinance,
}: UpdateAnnouncementModalProps) {
  return (
    <div
      className="modal-backdrop no-print"
      role="dialog"
      aria-modal="true"
      aria-label="What's new in MONO"
      onClick={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div
        className="modal-card"
        style={{
          maxWidth: 460,
          display: "grid",
          gap: 16,
          borderColor: "var(--accent-border)",
          boxShadow: "0 24px 64px rgba(0, 0, 0, 0.58), 0 0 28px var(--accent-glow)",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 10,
          }}
        >
          <span
            className="pill"
            style={{
              borderColor: "var(--accent-border)",
              color: "var(--accent-text)",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 10px",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.04em",
            }}
          >
            <Heart size={11} />
            NEW IN MONO
          </span>
          <button
            type="button"
            className="btn-icon"
            onClick={onDismiss}
            aria-label="Dismiss announcement"
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ display: "grid", gap: 6 }}>
          <h2 style={{ fontSize: 22, margin: 0, letterSpacing: "-0.02em" }}>
            He made it for you.
          </h2>
          <p className="muted" style={{ fontSize: 13.5, margin: 0, lineHeight: 1.5 }}>
            A brand-new <strong>Finance &amp; Forecast</strong> experience is now
            live inside MONO — built so every part of your present and future
            stays calm, clear, and effortlessly organized.
          </p>
        </div>

        <div style={{ display: "grid", gap: 10 }}>
          <div
            style={{
              display: "flex",
              gap: 11,
              padding: "10px 12px",
              borderRadius: 12,
              border: "1px solid var(--line)",
              background: "var(--bg-elevated)",
            }}
          >
            <Wallet size={17} style={{ color: "var(--accent)", flexShrink: 0, marginTop: 2 }} />
            <div style={{ fontSize: 12.5, lineHeight: 1.45 }}>
              <strong style={{ display: "block", marginBottom: 2 }}>
                Complete Finance Workspace
              </strong>
              <span className="muted">
                Track expenses &amp; income with custom categories, recurring date
                ranges, Kanban statuses, calendar cashflow, monthly budget limits,
                and Weekly / Monthly / Yearly reports.
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              gap: 11,
              padding: "10px 12px",
              borderRadius: 12,
              border: "1px solid var(--line)",
              background: "var(--bg-elevated)",
            }}
          >
            <Compass size={17} style={{ color: "var(--accent)", flexShrink: 0, marginTop: 2 }} />
            <div style={{ fontSize: 12.5, lineHeight: 1.45 }}>
              <strong style={{ display: "block", marginBottom: 2 }}>
                Future Experiences &amp; Forecast
              </strong>
              <span className="muted">
                Plan upcoming trips, experiences, and future goals with automatic
                monthly savings guidance — and move them to your Ledger in 1 click.
              </span>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              gap: 11,
              padding: "10px 12px",
              borderRadius: 12,
              border: "1px solid var(--line)",
              background: "var(--bg-elevated)",
            }}
          >
            <PartyPopper size={17} style={{ color: "var(--accent)", flexShrink: 0, marginTop: 2 }} />
            <div style={{ fontSize: 12.5, lineHeight: 1.45 }}>
              <strong style={{ display: "block", marginBottom: 2 }}>
                Savings Plans, Event Budgets &amp; Mino Advice
              </strong>
              <span className="muted">
                Set your monthly savings target, manage event budgets item by item,
                and ask <strong>Mino</strong> anytime for friendly financial advice.
              </span>
            </div>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 8,
            marginTop: 4,
          }}
        >
          <button type="button" className="btn-secondary" onClick={onDismiss}>
            Got it
          </button>
          <button
            type="button"
            className="btn-primary-sm"
            onClick={onExploreFinance}
          >
            <Sparkles size={14} />
            Explore Finance
          </button>
        </div>
      </div>
    </div>
  );
}
