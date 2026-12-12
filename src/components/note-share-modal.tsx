"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Download, Share2, Sparkles, X } from "lucide-react";
import { Note, NoteFont, NoteVibe } from "@/types/mono";

interface NoteShareModalProps {
  note: Note;
  authorName: string;
  authorPhotoUrl?: string | null;
  accentColor: string;
  onClose: () => void;
}

type CardRatio = "square" | "story" | "wide";

interface CardTheme {
  id: string;
  label: string;
  bgStart: string;
  bgEnd: string;
  text: string;
  muted: string;
  badgeBg: string;
  glow: string;
}

const VIBE_LABELS: Record<NoteVibe, string> = {
  note: "NOTE",
  poem: "POEM",
  journal: "JOURNAL",
  quote: "QUOTE",
  idea: "IDEA",
};

function getContrastInk(hex: string): { text: string; muted: string; badgeBg: string } {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) {
    return {
      text: "#0c0c0c",
      muted: "rgba(12, 12, 12, 0.65)",
      badgeBg: "rgba(12, 12, 12, 0.12)",
    };
  }
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  if (lum > 0.56) {
    return {
      text: "#0c0c0c",
      muted: "rgba(12, 12, 12, 0.65)",
      badgeBg: "rgba(12, 12, 12, 0.12)",
    };
  }
  return {
    text: "#ffffff",
    muted: "rgba(255, 255, 255, 0.72)",
    badgeBg: "rgba(255, 255, 255, 0.16)",
  };
}

function getFontFamily(font: NoteFont): string {
  if (font === "serif") {
    return 'Georgia, "Times New Roman", Cambria, serif';
  }
  if (font === "mono") {
    return 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  }
  return 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.replace(/\r\n/g, "\n").split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push("");
      continue;
    }
    const words = para.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

export function NoteShareModal({
  note,
  authorName,
  authorPhotoUrl,
  accentColor,
  onClose,
}: NoteShareModalProps) {
  const accentInk = useMemo(() => getContrastInk(accentColor), [accentColor]);

  const themes: CardTheme[] = useMemo(
    () => [
      {
        id: "obsidian",
        label: "Obsidian",
        bgStart: "#09090b",
        bgEnd: "#17171c",
        text: "#f8f8f8",
        muted: "rgba(248, 248, 248, 0.56)",
        badgeBg: "rgba(255, 255, 255, 0.1)",
        glow: accentColor,
      },
      {
        id: "accent",
        label: "Theme Color",
        bgStart: accentColor,
        bgEnd: accentColor,
        text: accentInk.text,
        muted: accentInk.muted,
        badgeBg: accentInk.badgeBg,
        glow: "rgba(255, 255, 255, 0.28)",
      },
      {
        id: "paper",
        label: "Warm Paper",
        bgStart: "#f7f2e8",
        bgEnd: "#ece3d2",
        text: "#1c1917",
        muted: "rgba(28, 25, 23, 0.58)",
        badgeBg: "rgba(28, 25, 23, 0.08)",
        glow: "rgba(217, 169, 102, 0.25)",
      },
      {
        id: "velvet",
        label: "Midnight",
        bgStart: "#100f24",
        bgEnd: "#24193f",
        text: "#f3f0ff",
        muted: "rgba(243, 240, 255, 0.62)",
        badgeBg: "rgba(243, 240, 255, 0.12)",
        glow: "#8b5cf6",
      },
      {
        id: "forest",
        label: "Forest",
        bgStart: "#0c1e19",
        bgEnd: "#19382e",
        text: "#ecfdf5",
        muted: "rgba(236, 253, 245, 0.62)",
        badgeBg: "rgba(236, 253, 245, 0.12)",
        glow: "#34d399",
      },
      {
        id: "rosewood",
        label: "Rosewood",
        bgStart: "#240f17",
        bgEnd: "#411927",
        text: "#fff1f2",
        muted: "rgba(255, 241, 242, 0.64)",
        badgeBg: "rgba(255, 241, 242, 0.13)",
        glow: "#fb7185",
      },
    ],
    [accentColor, accentInk]
  );

  const [themeId, setThemeId] = useState("accent");
  const [ratio, setRatio] = useState<CardRatio>("square");
  const [font, setFont] = useState<NoteFont>(note.font || "serif");
  const [showAuthor, setShowAuthor] = useState(true);
  const [excerpt, setExcerpt] = useState(note.content);
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [avatarImg, setAvatarImg] = useState<HTMLImageElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!authorPhotoUrl) {
      setAvatarImg(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => setAvatarImg(img);
    img.onerror = () => setAvatarImg(null);
    img.src = authorPhotoUrl;
  }, [authorPhotoUrl]);

  const activeTheme = themes.find((t) => t.id === themeId) || themes[0];

  const dimensions = useMemo(() => {
    if (ratio === "story") return { w: 1080, h: 1920 };
    if (ratio === "wide") return { w: 1600, h: 900 };
    return { w: 1080, h: 1080 };
  }, [ratio]);

  // Draw crisp 1080p Spotify-style share card onto Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { w, h } = dimensions;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // 1. Background gradient
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, activeTheme.bgStart);
    grad.addColorStop(1, activeTheme.bgEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // 2. Soft atmospheric glow
    const glow = ctx.createRadialGradient(
      w * 0.82,
      h * 0.16,
      10,
      w * 0.82,
      h * 0.16,
      Math.max(w, h) * 0.58
    );
    glow.addColorStop(0, activeTheme.glow);
    glow.addColorStop(1, "transparent");
    ctx.save();
    ctx.globalAlpha = themeId === "accent" ? 0.18 : 0.16;
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();

    // 3. Subtle editorial border inset
    const padX = Math.round(w * 0.085);
    const padY = Math.round(h * 0.085);
    ctx.save();
    ctx.strokeStyle = activeTheme.muted;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 2;
    ctx.strokeRect(padX * 0.45, padY * 0.45, w - padX * 0.9, h - padY * 0.9);
    ctx.restore();

    const contentWidth = w - padX * 2;
    const fontFamily = getFontFamily(font);

    // 4. Vibe pill top-left
    const vibeText = VIBE_LABELS[note.vibe] || "NOTE";
    ctx.font = `700 22px Inter, -apple-system, sans-serif`;
    const badgeMetrics = ctx.measureText(vibeText);
    const badgeW = badgeMetrics.width + 38;
    const badgeH = 44;
    ctx.fillStyle = activeTheme.badgeBg;
    ctx.beginPath();
    ctx.roundRect(padX, padY, badgeW, badgeH, 999);
    ctx.fill();

    ctx.fillStyle = activeTheme.text;
    ctx.textBaseline = "middle";
    ctx.fillText(vibeText, padX + 19, padY + badgeH / 2 + 1);

    // 5. Title (optional)
    let cursorY = padY + badgeH + (ratio === "wide" ? 38 : 54);
    if (note.title.trim()) {
      ctx.fillStyle = activeTheme.muted;
      ctx.font = `600 ${ratio === "wide" ? 30 : 32}px ${fontFamily}`;
      ctx.textBaseline = "top";
      const titleLines = wrapLines(ctx, note.title.trim(), contentWidth).slice(0, 2);
      for (const line of titleLines) {
        ctx.fillText(line, padX, cursorY);
        cursorY += 42;
      }
      cursorY += 20;
    }

    // 6. Main body text (auto-scale font size so verses/notes always fit beautifully)
    const bodyText = excerpt.trim() || "Write something worth keeping…";
    const footerReserve = padY + 95;
    const availableH = h - cursorY - footerReserve;

    let bodySize = ratio === "story" ? 54 : ratio === "wide" ? 44 : 48;
    let lines: string[] = [];
    let lineHeight = bodySize * 1.42;

    while (bodySize >= 24) {
      ctx.font = `${font === "serif" ? "500" : "700"} ${bodySize}px ${fontFamily}`;
      lineHeight = Math.round(bodySize * 1.42);
      lines = wrapLines(ctx, bodyText, contentWidth);
      if (lines.length * lineHeight <= availableH) break;
      bodySize -= 3;
    }

    const maxVisibleLines = Math.max(1, Math.floor(availableH / lineHeight));
    const displayLines = lines.slice(0, maxVisibleLines);
    if (lines.length > maxVisibleLines && displayLines.length > 0) {
      displayLines[displayLines.length - 1] =
        displayLines[displayLines.length - 1].replace(/\s+\S*$/, "") + "…";
    }

    // Vertically center body nicely within available space
    const blockH = displayLines.length * lineHeight;
    let textY = cursorY + Math.max(0, Math.round((availableH - blockH) * 0.35));

    ctx.fillStyle = activeTheme.text;
    ctx.textBaseline = "top";
    for (const line of displayLines) {
      if (line) {
        ctx.fillText(line, padX, textY);
      }
      textY += lineHeight;
    }

    // 7. Footer bar (author + date on left, MONO wordmark on right)
    const footerY = h - padY - 36;
    ctx.save();
    ctx.strokeStyle = activeTheme.muted;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padX, footerY - 24);
    ctx.lineTo(w - padX, footerY - 24);
    ctx.stroke();
    ctx.restore();

    ctx.textBaseline = "middle";
    if (showAuthor) {
      const dateStr = new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      }).format(note.updatedAt ? new Date(note.updatedAt) : new Date());
      let textStartX = padX;
      if (avatarImg) {
        const avSize = 44;
        const avX = padX;
        const avY = footerY + 6 - avSize / 2;
        ctx.save();
        ctx.beginPath();
        ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(avatarImg, avX, avY, avSize, avSize);
        ctx.restore();
        textStartX = padX + avSize + 14;
      }
      ctx.fillStyle = activeTheme.muted;
      ctx.font = `500 24px Inter, -apple-system, sans-serif`;
      ctx.fillText(
        `${authorName || "MONO Writer"}  ·  ${dateStr}`,
        textStartX,
        footerY + 6
      );
    }

    ctx.fillStyle = activeTheme.text;
    ctx.font = `800 28px Inter, -apple-system, sans-serif`;
    const brandText = "M. MONO";
    const brandW = ctx.measureText(brandText).width;
    ctx.fillText(brandText, w - padX - brandW, footerY + 6);
  }, [activeTheme, authorName, avatarImg, dimensions, excerpt, font, note.title, note.updatedAt, note.vibe, ratio, showAuthor, themeId]);

  const toPngBlob = (): Promise<Blob | null> =>
    new Promise((resolve) => {
      canvasRef.current?.toBlob((blob) => resolve(blob), "image/png", 1);
    });

  const handleDownload = async () => {
    const blob = await toPngBlob();
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = (note.title || "mono-note")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40);
    a.href = url;
    a.download = `${slug || "mono-note"}-card.png`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleNativeShare = async () => {
    setSharing(true);
    try {
      const blob = await toPngBlob();
      if (!blob) return;
      const file = new File([blob], "mono-note-card.png", { type: "image/png" });
      if (
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        typeof navigator.canShare === "function" &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: note.title || "MONO Note",
          text: excerpt.slice(0, 200),
          files: [file],
        });
      } else {
        await handleDownload();
      }
    } catch {
      // User cancelled share sheet
    } finally {
      setSharing(false);
    }
  };

  const handleCopyText = async () => {
    const formatted = [
      note.title ? `${note.title}\n` : "",
      excerpt.trim(),
      showAuthor ? `\n— ${authorName || "MONO"}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    await navigator.clipboard.writeText(formatted);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Share note card"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-card share-modal-card">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            marginBottom: 14,
          }}
        >
          <h2
            style={{
              margin: 0,
              fontSize: 17,
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <Sparkles size={16} />
            Share Card Studio
          </h2>
          <button
            type="button"
            className="btn-icon"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="share-modal-grid">
          {/* Live Canvas Preview */}
          <div className="share-preview-stage">
            <canvas
              ref={canvasRef}
              className={`share-preview-canvas ratio-${ratio}`}
            />
          </div>

          {/* Card Controls */}
          <div className="share-controls">
            <div>
              <span className="share-label">Card Vibe</span>
              <div className="share-theme-grid">
                {themes.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={`share-theme-chip ${themeId === t.id ? "active" : ""}`}
                    onClick={() => setThemeId(t.id)}
                  >
                    <span
                      className="share-theme-dot"
                      style={{
                        background: `linear-gradient(135deg, ${t.bgStart}, ${t.bgEnd})`,
                      }}
                    />
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="share-label">Format</span>
              <div className="segmented" style={{ width: "100%" }}>
                {(
                  [
                    { id: "square", label: "Square 1:1" },
                    { id: "story", label: "Story 9:16" },
                    { id: "wide", label: "Wide 16:9" },
                  ] as Array<{ id: CardRatio; label: string }>
                ).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    style={{ flex: 1 }}
                    className={ratio === r.id ? "active" : ""}
                    onClick={() => setRatio(r.id)}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="share-label">Typography</span>
              <div className="segmented" style={{ width: "100%" }}>
                {(
                  [
                    { id: "serif", label: "Editorial" },
                    { id: "sans", label: "Modern" },
                    { id: "mono", label: "Typewriter" },
                  ] as Array<{ id: NoteFont; label: string }>
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    style={{ flex: 1 }}
                    className={font === f.id ? "active" : ""}
                    onClick={() => setFont(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="share-excerpt">
                Excerpt on card (edit to highlight specific lines/stanzas)
              </label>
              <textarea
                id="share-excerpt"
                rows={4}
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                style={{ fontSize: 12.5, lineHeight: 1.5 }}
              />
            </div>

            <label className="toggle-row" style={{ padding: "8px 10px" }}>
              <span>Show author & date signature</span>
              <input
                type="checkbox"
                checked={showAuthor}
                onChange={(e) => setShowAuthor(e.target.checked)}
              />
            </label>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
              <button
                type="button"
                className="btn-primary-sm"
                style={{ flex: 1 }}
                onClick={handleNativeShare}
                disabled={sharing}
              >
                <Share2 size={14} />
                {sharing ? "Preparing…" : "Share Card"}
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={handleDownload}
              >
                <Download size={14} />
                PNG
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={handleCopyText}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
                {copied ? "Copied" : "Text"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
