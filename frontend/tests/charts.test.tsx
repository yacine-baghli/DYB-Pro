import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MetricBar, ScoreBar, Sparkline, Tip, fraction } from "@/components/Charts";
import PixelSprite, { glyphFor, paletteFor } from "@/components/PixelSprite";

describe("chart primitives", () => {
  it("normalises a value into its range without leaving the track", () => {
    expect(fraction(5, 0, 10)).toBe(0.5);
    expect(fraction(-5, 0, 10)).toBe(0);
    expect(fraction(50, 0, 10)).toBe(1);
    expect(fraction(5, 3, 3)).toBe(0);
  });

  it("flags a metric that misses its gate and keeps the number readable", () => {
    render(
      <MetricBar
        name="melting_temperature"
        value={41}
        sd={4}
        unit="C"
        gate={45}
        gateDir="gte"
        tip="predicted Tm against the 45 C stability gate"
      />,
    );
    expect(screen.getByTestId("metric-bar").textContent).toContain("41 ±4 C");
    expect(document.querySelector(".m-fill")?.className).toContain("bad");
    expect(screen.getByLabelText(/melting_temperature: predicted Tm/)).toBeInTheDocument();
  });

  it("does not flag a metric that clears its gate", () => {
    render(<MetricBar name="soluble_fraction" value={0.8} gate={0.5} gateDir="gte" />);
    expect(document.querySelector(".m-fill")?.className).not.toContain("bad");
  });

  it("keeps hover explanations reachable by keyboard", () => {
    render(
      <>
        <Tip text="what this surface means" label="panel" />
        <ScoreBar value={0.842} tip="composite 0.842" />
      </>,
    );
    expect(screen.getByTestId("tip")).toHaveAttribute("data-tip", "what this surface means");
    expect(screen.getByTestId("score-bar")).toHaveAttribute("tabindex", "0");
    expect(screen.getByTestId("score-bar").textContent).toContain("0.842");
  });

  it("draws a trend even when every value is identical", () => {
    render(<Sparkline values={[2, 2, 2]} label="residual trend" />);
    expect(screen.getByTestId("sparkline")).toBeInTheDocument();
    expect(screen.getByLabelText("residual trend")).toBeInTheDocument();
  });
});

describe("pixel sprites", () => {
  it("gives every role family its own colour palette", () => {
    const families = ["orchestrator", "literature", "metrics", "planner"];
    const palettes = families.map((f) => paletteFor(f).join());
    expect(new Set(palettes).size).toBe(families.length);
    families.forEach((f) => {
      expect(glyphFor(f)).toHaveLength(8);
      expect(paletteFor(f).length).toBeGreaterThan(1);
    });
    expect(paletteFor("unknown-role")).toEqual(paletteFor("default"));
  });

  it("only animates a sprite when the backend run is active", () => {
    const { container: idle } = render(
      <PixelSprite family="literature" color="var(--idle)" active={false} title="literature — queued" />,
    );
    const { container: live } = render(
      <PixelSprite family="literature" color="var(--searching)" active title="literature — searching" />,
    );
    expect(idle.querySelector(".sprite")?.getAttribute("class")).not.toContain("active");
    expect(live.querySelector(".sprite")?.getAttribute("class")).toContain("active");
  });
});
