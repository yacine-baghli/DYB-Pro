"use client";

/**
 * Chart + hover-explanation primitives. The design language prefers a chart over a
 * paragraph, so any prose a chart replaces is attached to a <Tip> instead of being
 * rendered inline.
 */

export function Tip({ text, label = "explain" }: { text: string; label?: string }) {
  return (
    <button
      type="button"
      className="tip"
      data-tip={text}
      aria-label={`${label}: ${text}`}
      data-testid="tip"
      onClick={(e) => e.currentTarget.focus()}
    >
      i
    </button>
  );
}

function clamp01(v: number) {
  if (!Number.isFinite(v)) return 0;
  return Math.max(0, Math.min(1, v));
}

export function fraction(value: number, min: number, max: number): number {
  if (max === min) return 0;
  return clamp01((value - min) / (max - min));
}

/**
 * A value with its uncertainty band, optionally measured against an accept/reject
 * gate — the shape almost every agent metric arrives in (`value ± sd` vs a threshold).
 */
export function MetricBar({
  name,
  value,
  sd,
  unit,
  min = 0,
  max,
  gate,
  gateDir = "gte",
  tip,
  display,
}: {
  name: string;
  value: number;
  sd?: number | null;
  unit?: string | null;
  min?: number;
  max?: number;
  gate?: number | null;
  gateDir?: "gte" | "lte";
  tip?: string;
  display?: string;
}) {
  const hi = max ?? Math.max(value + (sd ?? 0) * 2, gate ?? 0, 1) * 1.15;
  const pct = fraction(value, min, hi) * 100;
  const sdLeft = fraction(value - (sd ?? 0), min, hi) * 100;
  const sdRight = fraction(value + (sd ?? 0), min, hi) * 100;
  const failing =
    gate === undefined || gate === null
      ? false
      : gateDir === "gte"
        ? value < gate
        : value > gate;
  const marginal =
    gate === undefined || gate === null || sd === undefined || sd === null || sd === 0
      ? false
      : Math.abs(value - gate) < sd;
  const tone = failing ? "bad" : marginal ? "warn" : "";

  return (
    <div className="metric-bar" data-testid="metric-bar">
      <span className="m-name">
        {name}
        {tip && <Tip text={tip} label={name} />}
      </span>
      <span className="m-track">
        <span className={`m-fill ${tone}`.trim()} style={{ width: `${pct}%` }} />
        {sd !== undefined && sd !== null && sd > 0 && (
          <span className="m-sd" style={{ left: `${sdLeft}%`, width: `${Math.max(sdRight - sdLeft, 1)}%` }} />
        )}
        {gate !== undefined && gate !== null && (
          <span
            className="m-gate"
            style={{ left: `${fraction(gate, min, hi) * 100}%` }}
            data-tip={`gate: ${gateDir === "gte" ? "≥" : "≤"} ${gate}${unit || ""}`}
          />
        )}
      </span>
      <span className="m-value">
        {display ?? `${value}${sd !== undefined && sd !== null ? ` ±${sd}` : ""}${unit ? ` ${unit}` : ""}`}
      </span>
    </div>
  );
}

/** Compact 0→1 score with its number, for dense tables. */
export function ScoreBar({
  value,
  max = 1,
  digits = 3,
  tip,
}: {
  value: number;
  max?: number;
  digits?: number;
  tip?: string;
}) {
  return (
    <span
      className="score-bar"
      data-testid="score-bar"
      data-tip={tip}
      tabIndex={tip ? 0 : undefined}
      aria-label={tip}
    >
      <span className="s-num">{value.toFixed(digits)}</span>
      <span className="s-track">
        <span className="s-fill" style={{ width: `${fraction(value, 0, max) * 100}%` }} />
      </span>
    </span>
  );
}

/** Trend of a series (e.g. |residual| first → latest, scores across rounds). */
export function Sparkline({
  values,
  label,
  stroke = "var(--accent)",
}: {
  values: number[];
  label?: string;
  stroke?: string;
}) {
  if (values.length === 0) return null;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const W = 100;
  const H = 26;
  const step = values.length > 1 ? W / (values.length - 1) : W;
  const pts = values.map((v, i) => {
    const y = H - 3 - fraction(v, lo, hi === lo ? lo + 1 : hi) * (H - 6);
    return `${(i * step).toFixed(1)},${y.toFixed(1)}`;
  });
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={label || "trend"} data-testid="sparkline">
      <polyline points={pts.join(" ")} fill="none" stroke={stroke} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      <circle cx={(values.length - 1) * step} cy={Number(pts[pts.length - 1].split(",")[1])} r={1.8} fill={stroke} />
    </svg>
  );
}
