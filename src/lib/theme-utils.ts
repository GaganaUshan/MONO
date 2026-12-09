export const DEFAULT_ACCENT = "#d7ff5f";

export const ACCENT_PRESETS: Array<{ name: string; hex: string }> = [
  { name: "Acid Lime", hex: "#d7ff5f" },
  { name: "Cyber Cyan", hex: "#5ce1e6" },
  { name: "Electric Violet", hex: "#a78bfa" },
  { name: "Solar Amber", hex: "#ffb84d" },
  { name: "Neon Rose", hex: "#ff6b8b" },
  { name: "Pure White", hex: "#ffffff" },
];

export function normalizeHex(input: string): string | null {
  const trimmed = input.trim();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  if (/^#[0-9a-fA-F]{6}$/.test(withHash)) {
    return withHash.toLowerCase();
  }
  if (/^#[0-9a-fA-F]{3}$/.test(withHash)) {
    const [, r, g, b] = withHash;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return null;
}

export function applyAccentVariables(
  root: HTMLElement,
  accentHex: string | undefined,
  resolvedTheme: "dark" | "light"
): void {
  const hex =
    normalizeHex(accentHex || "") ||
    (resolvedTheme === "light" ? "#111111" : DEFAULT_ACCENT);

  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const ink = luminance > 0.56 ? "#0c0c0c" : "#ffffff";

  root.style.setProperty("--accent", hex);
  root.style.setProperty("--accent-dim", `rgba(${r}, ${g}, ${b}, 0.14)`);
  root.style.setProperty("--accent-border", `rgba(${r}, ${g}, ${b}, 0.38)`);
  root.style.setProperty("--accent-glow", `rgba(${r}, ${g}, ${b}, 0.45)`);
  root.style.setProperty("--accent-ink", ink);
}

