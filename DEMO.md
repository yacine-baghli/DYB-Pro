# Foldsmith demo — 90 seconds

## Start (one command)

```bash
cp .env.example .env      # optionally paste DEVIN_API_KEY + DEVIN_ORG_ID
docker compose up --build
open http://localhost:3000
```

Everything comes up seeded: a demo project (GB1 as the design target, human IgG1 CH3 as the binding
partner), root commits for the sequence and structure, and demo API keys.

The header badge tells you which engine is live:

* **`real Devin agents · v3`** — `DEVIN_API_KEY` + `DEVIN_ORG_ID` are set; cycles create real Devin
  sessions and every card links to them.
* **`local-simulation (no Devin key)`** — no credentials; the same deterministic toolkit runs
  in-process and *everything* produced is labelled `local-simulation`. Never presented as Devin work.

## The three clicks

| # | Click | What a stranger sees |
| - | ----- | -------------------- |
| 1 | **load demo project** | Brief pre-filled: *improve GB1 thermal stability and solubility without losing predicted Fc binding.* Version DAG already holds the parent commit. Drag in your own FASTA/PDB/CIF/CSV instead if you prefer. |
| 2 | **run design cycle** | Orchestrator session appears, plans the round, then fans out to sequence / structure / docking-MD / literature / ranking children. Each card shows status, ACUs against its limit, live log, and a link to its session. The observation log fills as evidence lands. |
| 3 | **export CSV / JSON / FASTA** | The wet-lab shortlist: ranked designs with composite score, confidence, Pareto flag, mutations, "why this" and "why not next", plus vector + codon-optimized ORF, QuikChange primers with Tm, predicted assay read-outs, per-design cost, and the money avoided versus testing the whole pool. |

## The 90-second narration

1. **0:00 — the problem.** Wet-lab validation is the expensive step. Every design you *don't* need to
   order is money and weeks saved. (Point at the economics badges: shortlist cost vs
   test-everything cost, and the savings percentage.)
2. **0:15 — the brief.** Type the goal in English, drop a FASTA/PDB. No pipeline configuration.
3. **0:30 — Devin as supervisor.** One orchestrator plans the round and spawns specialist children
   with role playbooks, tags and ACU ceilings; each returns a schema-validated handoff. Click through
   to a session — the provenance is real, not a progress bar.
4. **0:50 — the version graph.** Each design is an immutable commit: sequence, structure, scores,
   parent, agent, prompt, citations. Click a node: mutations, filters, "why". Branch it, diff it,
   merge it — conflicts are reported, never silently resolved.
5. **1:05 — the shortlist.** Ranked with uncertainty, hard developability filters kept separate from
   soft scores, and an explicit "why this, not that" for every rejection. Constructs, primers and
   assays are ready to order.
6. **1:20 — the loop closes.** Hit **run design cycle** again. Round 2 reads the graph, the mutation
   ledger and the exclusions from round 1, so it never re-proposes what already failed. That is the
   compounding asset.

## The research loop (the part people remember)

Below the design cycle sit panes 5-9: the always-on Research Daemon, the labelling studio, the
immutable research cache, the wet-lab loop and *what we learned v1 -> latest*. The 90-second research
path is five clicks:

| # | Click | What a stranger sees |
| - | ----- | -------------------- |
| 1 | **seed demo campaign** | Builds the seeded history through the real code paths: three versions (GB1 wild-type -> `v2-core-packing` -> `v3-core-packing-stacked`), cached papers, one simulated wet-lab round per version, and a shrinking drift table. Takes ~1 min; the button disables once the campaign has results. |
| 2 | **add label** in *Label residues* | Select residues, pick `liability`, save. The daemon queue depth jumps immediately — a label is a first-class research object, not a sticky note. |
| 3 | **run due work now** in the daemon pane | The daemon detects what changed, replays cached research, searches papers, recomputes physics/chemistry/math metrics, updates drift, and appends a Research Event. Watch the event feed and the paper tab grow. |
| 4 | **propose wet-lab pack → register simulated results** in *Wet-lab loop* | Ranked constructs, primers, assays by information per dollar, accept/reject thresholds — then a simulated measurement (`simulator, not a real lab`) with its documented error model. Or paste real CSV/JSON. |
| 5 | **v1 → latest** pane | Lessons, per-metric drift with *shrinking* flags, and the next-version proposal: target metric, mutations, rationale, predicted wet-lab outcome, exclusions, skills used. |

Seed it from the command line instead if you prefer:

```bash
docker compose exec api python -m app.seed          # users + demo project + full campaign
curl -s -X POST -H "X-API-Key: $KEY" \
  localhost:8000/api/projects/$PID/research/seed-campaign | jq '.versions, .drift_metrics'
```

The seeded campaign is intentionally not free of error: the simulator injects a documented systematic
optimism (for example -3.4 C on Tm, recorded in `error_model.systematic_bias`), and the drift model
learns it, so the absolute Tm residual shrinks across v1 -> v3. That is the product claim, visible.

## Second cycle

Run a second cycle without changing anything. Then check:

* `GET /api/projects/{id}/memory` → the digest the next orchestrator actually reads: completed rounds,
  best and failed designs, mutation ledger, exclusions with reasons, open questions.
* The DAG gains a second generation branching off round 1's winner.
* Round 2's rationale references round 1's failures.

## Useful endpoints during the demo

```bash
KEY=foldsmith-demo-scientist
curl -s localhost:8000/api/providers            | jq          # engine + reachability
curl -s -H "X-API-Key: $KEY" localhost:8000/api/projects | jq
curl -s -H "X-API-Key: $KEY" "localhost:8000/api/projects/$PID/graph" | jq '.nodes|length'
curl -s -H "X-API-Key: $KEY" "localhost:8000/api/cycles/$CID/shortlist" | jq '.pack.economics'
curl -s -H "X-API-Key: $KEY" "localhost:8000/api/cycles/$CID/export?fmt=csv"
open http://localhost:8000/docs                              # OpenAPI
```

Demo keys (rotate for anything real): `foldsmith-demo-admin`, `foldsmith-demo-scientist`,
`foldsmith-demo-viewer` — RBAC is enforced, so the viewer key can read the graph but cannot start a
cycle.

## If something is off

* Badge shows *Devin unreachable* → key or `DEVIN_ORG_ID` wrong for the chosen `DEVIN_API_FLAVOR`;
  `GET /api/providers` returns the API error verbatim.
* `run design cycle` refuses with *upload a sequence or structure first* → the selected project has no
  root commit; click **load demo project** or upload a FASTA.
* Cycle status `partial` → designs were produced but none passed the hard developability filters; the
  shortlist panel shows exactly which filter rejected what.
