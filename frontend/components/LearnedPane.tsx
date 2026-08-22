"use client";

import { MetricBar, Sparkline, Tip } from "@/components/Charts";
import type { Learned, Proposal } from "@/lib/api";
import { fmt } from "@/lib/research";

export default function LearnedPane({
  learned,
  proposal,
  busy,
  onProposal,
}: {
  learned: Learned | null;
  proposal: Proposal | null;
  busy: string | null;
  onProposal: () => void;
}) {
  return (
    <div>
      {learned ? (
        <>
          <p style={{ margin: "0 0 10px", display: "flex", alignItems: "center", gap: 6 }}>
            <b>{learned.headline}</b>
            <Tip
              text="Merged campaign knowledge: what changed v1→latest, whether in-silico↔wet-lab drift is shrinking, and the next version the daemon would build."
              label="what we learned"
            />
          </p>

          {learned.drift.length > 0 ? (
            <div className="chart" data-testid="drift-chart">
              <div className="legend">
                <span>|residual| first → latest</span>
                <span>bar = latest |residual|, gate = first</span>
              </div>
              {learned.drift.map((d) => (
                <div key={d.metric} className="row" style={{ gap: 8, alignItems: "center" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <MetricBar
                      name={d.metric}
                      value={Number(d.latest_abs_residual) || 0}
                      max={Math.max(Number(d.first_abs_residual) || 0, Number(d.latest_abs_residual) || 0) * 1.2 || 1}
                      gate={Number(d.first_abs_residual) || 0}
                      gateDir="lte"
                      display={`${fmt(d.latest_abs_residual)} (was ${fmt(d.first_abs_residual)})`}
                      tip={`n=${d.n} paired records · bias ${fmt(d.bias)} · rmse ${fmt(d.rmse)} — the predictor is ${
                        d.shrinking ? "getting closer to the wet lab" : "not yet converging"
                      }.`}
                    />
                  </div>
                  <span style={{ width: 54, flex: "none" }}>
                    <Sparkline
                      values={[Number(d.first_abs_residual) || 0, Number(d.latest_abs_residual) || 0]}
                      label={`${d.metric} residual trend`}
                      stroke={d.shrinking ? "var(--ok)" : "var(--bad)"}
                    />
                  </span>
                  <span className={`pill ${d.shrinking ? "ok" : "no"}`}>
                    {d.shrinking ? "shrinking" : "not yet"}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted">no paired in-silico↔wet-lab records yet — drift is unmeasured</p>
          )}

          {learned.lessons.length > 0 && (
            <details className="more" data-testid="lessons">
              <summary>{learned.lessons.length} cross-version lessons</summary>
              <ul className="steps" style={{ marginTop: 8 }}>
                {learned.lessons.slice(0, 8).map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </details>
          )}
        </>
      ) : (
        <p className="muted">no campaign knowledge yet</p>
      )}

      <div className="row" style={{ marginTop: 12 }}>
        <button
          type="button"
          data-testid="proposal-refresh"
          onClick={onProposal}
          disabled={busy === "proposal"}
        >
          {busy === "proposal" ? "proposing…" : "propose next version"}
        </button>
      </div>

      {proposal && !proposal.proposed && (
        <p className="muted" style={{ marginTop: 10 }} data-testid="proposal-blocked">
          no next version proposed for {proposal.target_metric}:{" "}
          {proposal.reason ?? "no candidate survived the filters"}
        </p>
      )}

      {proposal?.proposed && (
        <div style={{ marginTop: 10 }} className="glass">
          <h3 className="subhead" style={{ marginTop: 0 }}>
            {proposal.proposed.label} · target {proposal.target_metric}
            <Tip
              text={`${proposal.why_this_metric ?? "target chosen by the daemon"} — ${
                proposal.proposed.rationale
              }`}
              label="why this design"
            />
          </h3>
          <p className="mono" style={{ margin: "0 0 8px" }}>
            {proposal.proposed.mutations.join(" + ") || "no mutations"}
          </p>
          <div className="chart">
            {Object.entries(proposal.proposed.predicted_wetlab).map(([metric, p]) => (
              <MetricBar
                key={metric}
                name={metric}
                value={Number(p.value)}
                sd={p.sd === null || p.sd === undefined ? null : Number(p.sd)}
                unit={p.unit}
                tip={`predicted by ${p.method} (${p.skill}) — uncertainty is the ± sd band, not a measurement.`}
              />
            ))}
          </div>
          <div className="legend" style={{ marginTop: 8 }}>
            <span data-tip={`skills: ${(proposal.skills_used ?? []).join(", ") || "none"}`}>
              {(proposal.skills_used ?? []).length} skills
            </span>
            {(proposal.excluded_by_history ?? []).length > 0 && (
              <span data-tip={`excluded by history: ${proposal.excluded_by_history?.join(", ")}`}>
                {proposal.excluded_by_history?.length} excluded by history
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
