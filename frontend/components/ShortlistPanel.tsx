"use client";

import { useState } from "react";
import { MetricBar, ScoreBar, Tip } from "@/components/Charts";
import { api, type Shortlist } from "@/lib/api";

function money(v: number) {
  return `$${v.toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export default function ShortlistPanel({
  shortlist,
  cycleId,
}: {
  shortlist: Shortlist | null;
  cycleId: string | null;
}) {
  const [open, setOpen] = useState<string | null>(null);

  if (!shortlist) {
    return (
      <p className="hint">
        The wet-lab shortlist appears once a cycle commits designs — ranked, with uncertainty and
        “why this, not that”.
      </p>
    );
  }
  const { pack, ranked, narrative } = shortlist;
  const econ = pack.economics;

  return (
    <div>
      <p style={{ marginTop: 0 }}>
        <b>{narrative.headline}</b>
      </p>
      <div className="chart" style={{ marginBottom: 12, maxWidth: 560 }} data-testid="economics-chart">
        <MetricBar
          name="shortlist spend"
          value={econ.shortlist_cost_usd}
          max={Math.max(econ.test_everything_cost_usd, econ.shortlist_cost_usd, 1)}
          display={money(econ.shortlist_cost_usd)}
          tip={`Ordering ${econ.shortlist_size} of ${econ.candidate_pool} candidates costs ${money(
            econ.shortlist_cost_usd,
          )} — ${money(econ.savings_usd)} (${econ.savings_pct}%) less than testing everything.`}
        />
        <MetricBar
          name="test everything"
          value={econ.test_everything_cost_usd}
          max={Math.max(econ.test_everything_cost_usd, econ.shortlist_cost_usd, 1)}
          display={money(econ.test_everything_cost_usd)}
          tip="What it would cost to build and assay the whole candidate pool."
        />
        <div className="legend">
          <span data-tip="candidates ordered out of the scored pool" tabIndex={0}>
            {econ.shortlist_size}/{econ.candidate_pool} ordered
          </span>
          <span data-tip="spend avoided versus testing every candidate" tabIndex={0}>
            {money(econ.savings_usd)} avoided ({econ.savings_pct}%)
          </span>
          <span data-tip="expected number of designs that clear their gates" tabIndex={0}>
            ~{econ.expected_hits} expected hits
          </span>
        </div>
      </div>
      {cycleId && (
        <div className="row" style={{ marginBottom: 12 }}>
          {(["csv", "json", "fasta"] as const).map((fmt) => (
            <a key={fmt} href={api.downloadUrl(`/cycles/${cycleId}/export?fmt=${fmt}`)} download>
              <button className="secondary" type="button">
                export {fmt.toUpperCase()}
              </button>
            </a>
          ))}
        </div>
      )}
      <table>
        <thead>
          <tr>
            <th>#</th>
            <th>Design</th>
            <th>Score ± unc.</th>
            <th>Build</th>
            <th>
              Why
              <Tip text="Hover a row's why marker for the ranking rationale and what kept the next candidate off the list." />
            </th>
          </tr>
        </thead>
        <tbody>
          {pack.shortlist.map((item) => (
            <tr key={item.label}>
              <td className="mono">{item.rank}</td>
              <td>
                <b>{item.label}</b>
                <div className="muted">{item.mutations.filter(Boolean).join(", ") || "parent"}</div>
                <button
                  className="secondary"
                  type="button"
                  style={{ marginTop: 4, padding: "3px 8px", fontSize: 11 }}
                  onClick={() => setOpen(open === item.label ? null : item.label)}
                >
                  {open === item.label ? "hide" : "construct / primers / assays"}
                </button>
                {open === item.label && (
                  <div style={{ marginTop: 6 }}>
                    <div className="muted">
                      {item.construct.vector} · {item.construct.expression_host} ·{" "}
                      {item.construct.orf_length_bp} bp ORF · {item.cost.route}
                    </div>
                    <div className="mono" style={{ wordBreak: "break-all", margin: "4px 0" }}>
                      {item.sequence}
                    </div>
                    {item.primers.map((p) => (
                      <div key={p.mutation} className="mono muted">
                        {p.mutation}: F {p.forward} / R {p.reverse} (Tm {p.tm_c}°C)
                      </div>
                    ))}
                    {item.assay_plan.map((a) => (
                      <div key={a.assay} className="muted">
                        {a.assay} → {a.predicted_signal} ({money(a.estimated_cost_usd)})
                      </div>
                    ))}
                    <div className="muted" style={{ marginTop: 4 }}>
                      {item.citations.join(" · ")}
                    </div>
                  </div>
                )}
              </td>
              <td>
                <ScoreBar
                  value={item.composite_score}
                  tip={`composite ${item.composite_score.toFixed(3)} at confidence ${item.confidence.toFixed(
                    2,
                  )}${item.pareto_optimal ? " · pareto-optimal on cost vs score" : ""}`}
                />
                {item.pareto_optimal && <span className="pill ok">pareto</span>}
              </td>
              <td className="mono">{money(item.cost.total_usd)}</td>
              <td>
                <Tip
                  text={`${item.why}${item.why_not_next ? ` — not next: ${item.why_not_next}` : ""}`}
                  label={`why ${item.label}`}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2 style={{ marginTop: 16 }}>Rejected / deprioritized</h2>
      <table>
        <tbody>
          {ranked
            .filter((r) => !pack.shortlist.some((s) => s.label === r.label))
            .slice(0, 8)
            .map((r) => (
              <tr key={r.label}>
                <td>
                  <b>{r.label}</b>
                  <div className="muted">{r.composite_score.toFixed(3)}</div>
                </td>
                <td>
                  {r.failed_filters.length > 0 ? (
                    <span className="row">
                      {r.failed_filters.map((f) => (
                        <span
                          key={f}
                          className="pill no"
                          data-tip={r.excluded_reason || r.why}
                          tabIndex={0}
                        >
                          {f}
                        </span>
                      ))}
                    </span>
                  ) : (
                    <span className="pill" data-tip={r.excluded_reason || r.why} tabIndex={0}>
                      deprioritized
                    </span>
                  )}
                </td>
              </tr>
            ))}
        </tbody>
      </table>
      {pack.risks.length > 0 && (
        <>
          <h2 style={{ marginTop: 16 }}>
            Risks
            <Tip text="Liabilities flagged per design — hover a design for the specific notes." />
          </h2>
          <div className="row">
            {pack.risks.map((r) => (
              <span key={r.label} className="pill no" data-tip={r.notes.join("; ")} tabIndex={0}>
                {r.label} · {r.notes.length}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
