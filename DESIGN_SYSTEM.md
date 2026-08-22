# DYB Pro design system

Light, neo-brutalist workspace for protein designers: clean grays and deep slates, sharp 1px
containers on a strict geometric grid, and highly saturated blurple → electric-indigo → cyan accents
used only where they carry meaning. The system is high-density but calm — data carries the visual
weight, decoration carries none. Tokens live as CSS custom properties in `frontend/app/globals.css`
and are mirrored in the Figma file
[`4HWllBrJeNykXShmXUuqqh`](https://www.figma.com/design/4HWllBrJeNykXShmXUuqqh).

## Tokens

| Token | Value | Use |
| --- | --- | --- |
| `--bg` | `#f2f3f6` | app base, viewer stage |
| `--raised` | `#fafbfc` | panes, top bar, strips |
| `--panel` | `#ffffff` | cards, thumbnails, inputs |
| `--panel-2` | `#eef0f4` | secondary buttons, hover fills |
| `--line` | `#dcdfe6` | 1px hairline borders (the only separator) |
| `--line-strong` | `#b4bac6` | zone boundaries, hard shadow, DAG edges |
| `--ink` / `--text` | `#0b1120` / `#101828` | headings / primary type |
| `--muted` / `--faint` | `#475069` / `#6b7488` | secondary type, labels, metadata |
| `--accent` | `#4f39f6` | blurple: primary action, backbone trace, DAG nodes |
| `--accent-3` | `#6366f1` | electric indigo: gradient mid-stop, chart fills |
| `--accent-2` | `#06b6d4` | cyan: links, compare overlay |
| `--grad` | `135° blurple → indigo → cyan` | primary buttons, chart fills, active tabs |
| `--ok` / `--warn` / `--bad` | `#047857` / `#b45309` / `#d92d20` | pass / marginal / fail |

Type: `Inter`-style UI stack, `Geist Mono`/`JetBrains Mono` (`--font-mono`) for identifiers, scores,
ACU counters and timestamps. Sizes run 9.5–13px; uppercase 10px `.label` for zone headers. Corners
are deliberately sharp (`--radius: 2px`) and depth is a 2px hard offset (`--shadow-hard`), never a
blur — that is the neo-brutalist half of the language.

Layout: three fixed zones (`.workspace` grid = `--left-w` / `1fr` / `--right-w`), each pane scrolls
independently (`min-width: 0` on the center column, viewer, fold strip and thumbs so the strip
scrolls instead of widening the document), collapsing to a single column below 1180px.

## Graphs over prose

The rule is one or the other, never both: if a number or comparison can be a chart, it is a chart,
and the sentence it replaces moves into a hover/focus explanation. Primitives live in
`components/Charts.tsx`:

- `MetricBar` — value, optional `± sd` band, and an accept/reject gate tick. Fill turns `bad` when
  the value misses the gate and `warn` when it sits within one σ of it. Used for predicted vs
  measured wet-lab metrics, drift residuals, assay cost, ACU budget and shortlist economics.
- `ScoreBar` — compact 0→1 composite score for dense tables (shortlist rows, DAG selection, viewer).
- `Sparkline` — a trend (e.g. first → latest |residual|).
- `Tip` — the `i` affordance carrying the prose that a chart replaced.

Explanations use `[data-tip]`, shown on **hover and keyboard focus**, and every `Tip` is a real
`<button>` with an `aria-label` containing its text, so the explanation is reachable without a mouse
and readable by screen readers. Long rationale (lessons, construct notes, "why not next") sits in
tooltips or `<details>`, not in the default view.

## Zones

- **Left — Ask & Agent Control** (`components/AskPane.tsx`): inline prompt (not a chat bubble,
  `⌘/Ctrl+↵` runs a cycle), project picker, uploads, run controls, orchestrator plan/task list,
  recent briefs and session history — all bound to the existing API calls.
- **Center — Protein Viewer** (`components/ProteinViewer.tsx`) with tabs for the research daemon,
  version DAG, wet-lab shortlist, observation log, 3D structure and public database search. The
  backbone rendering is an explicitly labelled *schematic*: commits carry sequence, scores and
  mutations but no 3D coordinates, so the trace is deterministically derived from the commit id and
  mutation sites are marked from `GraphNode.mutations`.
- **Center-below — Folded version strip** (`components/FoldStrip.tsx`): every commit as a thumbnail
  with composite score and branch. Click loads it into the viewer; dragging one thumbnail onto
  another loads the drop target and overlays the dragged version for comparison.
- **Right — Pixel agent swarm** (`components/AgentSwarm.tsx`): one pixel sprite per `AgentRun`,
  grouped orchestrator / literature / metrics (sequence, structure, docking) / wetlab planner
  (ranking), with the cycle's ACU budget as a gated bar.
- **Research daemon** (`components/ResearchWorkspace.tsx`): `DaemonPane` (queue/heartbeat as badges),
  `LabelStudio` (residue labels with a colour legend), `ResearchFeed`, `WetlabLoop` (risk pills, cost
  and residual bars) and `LearnedPane` (drift bars + sparkline, proposal in glass).

## Pixel-agent states

Sprites are 8×8 glyphs (`components/PixelSprite.tsx`) rendered as SVG rects. **Colour palette =
role identity; motion and desaturation = real backend status.** Each role family has its own
saturated palette stepped through the accent family, so the swarm is colourful without inventing
activity:

| Family | Roles | Palette |
| --- | --- | --- |
| `orchestrator` | orchestrator | blurple / cyan / indigo / violet |
| `literature` | literature | teal / cyan / blurple / ice |
| `metrics` | sequence, structure, docking | indigo / amber / blurple / periwinkle |
| `planner` | ranking, wetlab-planner, planner | emerald / mint / blurple / pale mint |

Status still comes only from `AgentRun.status` returned by `/api/cycles/{id}/agents`:

| Backend status | Displayed state | Colour | Motion |
| --- | --- | --- | --- |
| `pending` / `queued` | queued | `--idle` | none (desaturated) |
| `running` | thinking | `--thinking` | pulse |
| `searching` | searching | `--searching` | pulse |
| `writing` | writing | `--writing` | pulse |
| `finished` / `succeeded` | done | `--ok` | none |
| `failed` / `timeout` | failed / timeout | `--bad` | none |
| `cancelled` | cancelled | `--warn` | none |

Motion is limited to one signature: `agent-pulse`, a 2.4s glow on active sprites, disabled under
`prefers-reduced-motion`. There are no spinners.

## Glass rule

`.glass` (62% white + blur + accent hairline) is the semantic cue for **agent-generated content
only**: agent activity feeds, the orchestrator plan strategy and the daemon's proposed version.
Human-authored surfaces (inputs, version metadata, tables) never use it, so frosted panels always
answer "the agent wrote this".

## Command palette

`⌘/Ctrl+K` toggles `components/CommandPalette.tsx`: run/cancel a cycle, load the demo project,
upload, switch center surface (including the research daemon, 3D structure and databases), exit
compare, refresh project. Arrow keys move, `↵` runs, `Esc` closes. Every command maps to an existing
handler — the palette adds no new behaviour.

## Honesty constraints

- Run controls that the API does not expose (`pause`, `resume`, `redirect`, `spawn`) are rendered
  disabled with a tooltip instead of faking a request; `cancel` is the live control.
- Provider labelling (`devin` vs `local-simulation`) is unchanged and still data-driven.
- Uncalibrated or missing metrics render as `unknown`/`no evidence` states; a `MetricBar` never
  invents a gate that the backend did not report.
