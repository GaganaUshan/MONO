"use client";

interface MonoLogoProps {
  size?: number;
  animated?: boolean;
  className?: string;
}

export function MonoLogo({
  size = 38,
  animated = false,
  className = "",
}: MonoLogoProps) {
  const height = Math.round((size * 280) / 520);

  return (
    <svg
      width={size}
      height={height}
      viewBox="0 0 520 280"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`mono-logo ${animated ? "is-animated" : ""} ${className}`.trim()}
      aria-label="MONO logo"
      role="img"
    >
      {/* Left M leg & fold */}
      <path
        className="mono-logo-part mono-logo-part-1"
        d="M16 56 C16 26 52 12 78 32 L192 138 C200 146 200 156 190 165 L162 190 C154 197 144 196 136 188 L94 146 L94 246 C94 260 84 268 70 268 L36 268 C24 268 16 260 16 248 Z"
      />
      {/* Interlocking diagonal bar */}
      <path
        className="mono-logo-part mono-logo-part-2"
        d="M150 218 C142 208 144 194 154 185 L356 20 C384 0 428 16 432 52 L434 86 C434 98 426 108 414 114 L362 138 L212 260 C200 270 182 268 172 256 Z"
      />
      {/* Bottom-right wedge */}
      <path
        className="mono-logo-part mono-logo-part-3"
        d="M276 230 L352 166 C358 161 364 165 364 173 L364 256 C364 264 358 268 350 268 L302 268 C280 268 266 244 276 230 Z"
      />
      {/* Signature period dot */}
      <circle
        className="mono-logo-part mono-logo-dot"
        cx="460"
        cy="216"
        r="42"
      />
    </svg>
  );
}

