"use client";

/**
 * 8x8 pixel-art sprites, one glyph per agent role family. Glyph cells reference a
 * palette slot (1..3) so each family reads as its own colourful character; the live
 * backend status only drives the halo/desaturation, never the identity.
 */
const GLYPHS: Record<string, string[]> = {
  orchestrator: [
    "..1111..",
    ".1....1.",
    ".1.22.1.",
    ".1.22.1.",
    "..1111..",
    "..3..3..",
    ".33..33.",
    "........",
  ],
  literature: [
    "........",
    ".111111.",
    ".1cccc1.",
    ".1c22c1.",
    ".1cccc1.",
    ".1c33c1.",
    ".111111.",
    "........",
  ],
  metrics: [
    "........",
    "......33",
    "....33.3",
    "..22...3",
    ".1.....3",
    ".1.....3",
    ".1111111",
    "........",
  ],
  planner: [
    "...11...",
    "..1221..",
    ".12..21.",
    ".1c..c1.",
    ".12..21.",
    "..1221..",
    "...33...",
    "........",
  ],
  default: [
    "..1111..",
    ".1....1.",
    ".1.22.1.",
    ".1....1.",
    ".111111.",
    ".1.33.1.",
    ".1....1.",
    "........",
  ],
};

/** Saturated palettes stepped through the blurple → indigo → cyan accent family. */
const PALETTES: Record<string, string[]> = {
  orchestrator: ["#4f39f6", "#06b6d4", "#6366f1", "#a78bfa"],
  literature: ["#0e7490", "#22d3ee", "#4f39f6", "#67e8f9"],
  metrics: ["#6366f1", "#f59e0b", "#4f39f6", "#c4b5fd"],
  planner: ["#047857", "#34d399", "#4f39f6", "#a7f3d0"],
  default: ["#4f39f6", "#6366f1", "#06b6d4", "#c7d2fe"],
};

export function glyphFor(family: string): string[] {
  return GLYPHS[family] || GLYPHS.default;
}

export function paletteFor(family: string): string[] {
  return PALETTES[family] || PALETTES.default;
}

function cellColor(cell: string, palette: string[]): string | null {
  switch (cell) {
    case "1":
    case "#":
      return palette[0];
    case "2":
      return palette[1];
    case "3":
      return palette[2];
    case "c":
      return palette[3];
    default:
      return null;
  }
}

export default function PixelSprite({
  family,
  color,
  active,
  title,
}: {
  family: string;
  color: string;
  active: boolean;
  title: string;
}) {
  const glyph = glyphFor(family);
  const palette = paletteFor(family);
  const cls = ["sprite", active ? "active" : "", color === "var(--idle)" ? "idle" : ""]
    .filter(Boolean)
    .join(" ");
  return (
    <svg
      className={cls}
      viewBox="0 0 8 8"
      role="img"
      aria-label={title}
      style={{ color }}
      data-testid={`sprite-${family}`}
    >
      <title>{title}</title>
      {glyph.flatMap((line, y) =>
        line.split("").map((cell, x) => {
          const fill = cellColor(cell, palette);
          return fill ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={fill} /> : null;
        }),
      )}
    </svg>
  );
}
