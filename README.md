# DYB Pro — a pre-wetlab protein design OS

DYB Pro is a workspace for protein-design scientists. You type a research goal, drop in
sequences/structures, and DYB Pro runs an autonomous in-silico design cycle that ends in a
**ranked, ready-to-order wet-lab shortlist** plus a **git-like version history** of every design
it ever proposed.

Devin is the research engine: one **orchestrator** session plans the cycle and fans out to
specialized **child agents** (sequence, structure, docking/MD, literature, ranking) through the
real Devin API. Every observation those agents make is committed to a protein version graph, and
the next cycle reads that graph before proposing anything.

```
NL brief + FASTA/PDB  ->  orchestrator plans  ->  child agents run toolkit
        ^                                                    |
        |                                                    v
  next cycle reads history  <-  immutable commits in version DAG  ->  wet-lab pack
```

## 90-second demo

```bash
cp .env.example .env          # add DEVIN_API_KEY / OPENAI_API_KEY if you have them
docker compose up --build     # one command
open http://localhost:3000
```

Three clicks: **Load demo project** → **Run design cycle** → **Export wet-lab shortlist**.

Then the research loop: **seed demo campaign** → label a residue → watch the always-on Research
Daemon react → **register simulated results** → read *what we learned v1 → latest* and the next-version
proposal.

**Pharmakon** builds a drug-discovery program on top of that history — small-molecule commits, a
staged gate ladder with autonomy levels and human signatures, wet-lab experiment proposals, assay
ingestion, prediction drift and a draft IND-style dossier. See [PHARMAKON.md](PHARMAKON.md), and
read its "what the numbers are — and are not" section before trusting any prediction.

See [DEMO.md](DEMO.md) for the narrated script, [REQUIREMENTS.md](REQUIREMENTS.md) for scope,
[ARCHITECTURE.md](ARCHITECTURE.md) for the system design,
[DEVIN_INTEGRATION.md](DEVIN_INTEGRATION.md) for exactly how the Devin API is used,
[WETLAB_LOOP.md](WETLAB_LOOP.md) for predict → measure → learn → recalibrate, and
[SKILLS/](SKILLS/README.md) for the six skill contracts.

## What's in the box

| Surface | Where |
| --- | --- |
| Workspace: brief + uploads, agent swarm, version DAG, observation log, shortlist | `frontend/` (Next.js) |
| REST API + OpenAPI (`/docs`) | `backend/app/api` |
| Protein version control (commits, diffs, branch/merge, lineage) | `backend/app/versioning` |
| In-silico toolkit (open source only, cited methods) | `backend/app/toolkit` |
| Real Devin API client + orchestrator/child fan-out | `backend/app/devin` |
| Ranking, wet-lab pack, history digest, OpenAI analysis | `backend/app/services` |
| Celery experiment queue with logs + retries | `backend/app/worker.py` |
| Always-on Research Daemon (durable queue, debounce, append-only events) | `backend/app/services/daemon.py` |
| Research Module: campaign, immutable paper cache, drift, insights | `backend/app/services/research.py` |
| Wet-lab loop: predict, plan, simulate/ingest, residuals, recalibrate | `backend/app/services/wetlab_loop.py` |
| Residue labels as first-class research objects | `backend/app/services/labels.py` |
| Tested skills (literature, math, physics, chemistry, drug discovery, wet-lab metrics) | `backend/app/skills` + [`SKILLS/`](SKILLS/README.md) |
| Seeded demo project (GB1 + IgG1 CH3) and 3-version campaign | `backend/app/seed.py`, `backend/app/services/demo_campaign.py` |
| Backend tests | `backend/tests` |
| Browser end-to-end tests | `frontend/e2e` |
| Pharmakon: programs, gates, molecules, dossier | `backend/app/pharma`, `backend/app/chem`, `frontend/app/pharmakon` |

## Modes

DYB Pro never pretends to be Devin. The execution provider of every agent run is recorded and
displayed:

* `devin` — real Devin sessions (requires `DEVIN_API_KEY`). Orchestrator + children, tags,
  playbooks, ACU limits, structured handoff, polling, cancellation.
* `local-simulation` — only when `ALLOW_LOCAL_SIMULATION=true` and no API key is present. The
  same toolkit runs in-process so the demo is still end-to-end, and every run/commit is labelled
  `local-simulation` in the API and the UI.

## Development

```bash
# backend tests: no network and no credentials needed
cd backend && pip install -r requirements.txt && pytest && ruff check .

# api only (SQLite + local artifact storage fallback)
uvicorn app.main:app --reload

# frontend
cd frontend && npm install && npm run typecheck && npm run build

# browser end-to-end (needs the API + web app running; see frontend/e2e/README.md)
cd frontend && npx playwright install chromium && npm run e2e
```

The compose stack runs Postgres, Redis, MinIO, the API, a Celery worker and the Next.js web app.
Running the API alone falls back to SQLite, local artifact storage and inline (eager) cycle
execution, so nothing extra is required for development.

## Private previews and public structure tools

The web app uses a same-origin `/api/dyb-pro` proxy by default. The browser only sends an API
key when a scientist explicitly enters an override; the server-side `DYB_PRO_API_KEY` is kept
out of the browser bundle. Set `NEXT_PUBLIC_API_BASE` only for legacy direct-to-backend
development. For private previews, set both `APP_BASIC_AUTH_USER` and
`APP_BASIC_AUTH_PASSWORD` to enable the optional HTTP Basic-auth gate.

The workspace also includes an honest-provenance search panel for public RCSB PDB, NIH PubChem
and EMBL-EBI ChEMBL APIs. A structure viewer renders the selected project's head commit when a
PDB structure is available, with a raw-PDB download fallback when it is not.

Licensed under the repository's LICENSE. No proprietary third-party code, UI, text or data is
used; all scoring methods are re-implemented from published, cited literature and are documented
in `backend/app/toolkit/CITATIONS.md`.
