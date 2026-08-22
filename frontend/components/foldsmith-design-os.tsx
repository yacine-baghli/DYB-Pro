'use client'

import { Activity, AlertTriangle, ArrowUpRight, Beaker, CheckCircle2, Cpu, Database, Download, GitBranch, Network, Play, RefreshCw, Upload, Workflow } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  foldsmithApi,
  type FoldsmithAgent,
  type FoldsmithCycle,
  type FoldsmithGraph,
  type FoldsmithObservation,
  type FoldsmithProject,
  type FoldsmithProvider,
  type FoldsmithShortlist,
} from '@/lib/foldsmith-api'

const TERMINAL = new Set(['committed', 'partial', 'failed', 'cancelled'])

function money(value: number) {
  return `$${value.toLocaleString(undefined, { maximumFractionDigits: 0 })}`
}

function statusTone(status: string) {
  if (['committed', 'succeeded', 'completed'].includes(status)) return 'is-good'
  if (['failed', 'cancelled'].includes(status)) return 'is-bad'
  return 'is-running'
}

export function FoldsmithDesignOs() {
  const [provider, setProvider] = useState<FoldsmithProvider | null>(null)
  const [projects, setProjects] = useState<FoldsmithProject[]>([])
  const [project, setProject] = useState<FoldsmithProject | null>(null)
  const [brief, setBrief] = useState('')
  const [cycle, setCycle] = useState<FoldsmithCycle | null>(null)
  const [agents, setAgents] = useState<FoldsmithAgent[]>([])
  const [graph, setGraph] = useState<FoldsmithGraph | null>(null)
  const [timeline, setTimeline] = useState<FoldsmithObservation[]>([])
  const [shortlist, setShortlist] = useState<FoldsmithShortlist | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')
  const uploadRef = useRef<HTMLInputElement>(null)

  const refreshProject = useCallback(async (selected: FoldsmithProject) => {
    const [fresh, nextGraph, nextTimeline, cycles] = await Promise.all([
      foldsmithApi.get<FoldsmithProject>(`/projects/${selected.id}`),
      foldsmithApi.get<FoldsmithGraph>(`/projects/${selected.id}/graph`),
      foldsmithApi.get<FoldsmithObservation[]>(`/projects/${selected.id}/timeline?limit=80`),
      foldsmithApi.get<FoldsmithCycle[]>(`/projects/${selected.id}/cycles`),
    ])
    setProject(fresh)
    setGraph(nextGraph)
    setTimeline(nextTimeline)
    const latest = cycles[0]
    if (latest) {
      setCycle(latest)
      setAgents(await foldsmithApi.get<FoldsmithAgent[]>(`/cycles/${latest.id}/agents`))
      if (TERMINAL.has(latest.status)) {
        setShortlist(await foldsmithApi.get<FoldsmithShortlist>(`/cycles/${latest.id}/shortlist`).catch(() => null))
      }
    }
  }, [])

  const selectProject = useCallback(async (selected: FoldsmithProject) => {
    setProject(selected)
    setBrief(selected.goal)
    setShortlist(null)
    setError('')
    await refreshProject(selected)
  }, [refreshProject])

  const load = useCallback(async () => {
    setError('')
    try {
      const [nextProvider, nextProjects] = await Promise.all([
        foldsmithApi.get<FoldsmithProvider>('/providers'),
        foldsmithApi.get<FoldsmithProject[]>('/projects'),
      ])
      setProvider(nextProvider)
      setProjects(nextProjects)
      const selected = nextProjects.find((item) => item.is_demo) ?? nextProjects[0]
      if (selected) await selectProject(selected)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Foldsmith could not be loaded.')
    }
  }, [selectProject])

  useEffect(() => { void load() }, [load])

  useEffect(() => {
    if (!cycle || TERMINAL.has(cycle.status) || !project) return
    const timer = window.setInterval(async () => {
      try {
        const fresh = await foldsmithApi.get<FoldsmithCycle>(`/cycles/${cycle.id}`)
        setCycle(fresh)
        setAgents(await foldsmithApi.get<FoldsmithAgent[]>(`/cycles/${cycle.id}/agents`))
        if (TERMINAL.has(fresh.status)) await refreshProject(project)
      } catch (pollError) {
        setError(pollError instanceof Error ? pollError.message : 'Cycle polling failed.')
      }
    }, 2000)
    return () => window.clearInterval(timer)
  }, [cycle, project, refreshProject])

  const seedDemo = async () => {
    setBusy('seed')
    setError('')
    try {
      const result = await foldsmithApi.post<{ project: FoldsmithProject }>('/demo/seed')
      const nextProjects = await foldsmithApi.get<FoldsmithProject[]>('/projects')
      setProjects(nextProjects)
      await selectProject(nextProjects.find((item) => item.id === result.project.id) ?? result.project)
    } catch (seedError) {
      setError(seedError instanceof Error ? seedError.message : 'Demo seed failed.')
    } finally {
      setBusy(null)
    }
  }

  const runCycle = async () => {
    if (!project || !brief.trim()) return
    setBusy('cycle')
    setError('')
    setShortlist(null)
    try {
      const created = await foldsmithApi.post<FoldsmithCycle>(`/projects/${project.id}/cycles`, { brief: brief.trim(), branch: 'main', acu_limit: 20 })
      setCycle(created)
      setAgents([])
    } catch (cycleError) {
      setError(cycleError instanceof Error ? cycleError.message : 'Design cycle failed to start.')
    } finally {
      setBusy(null)
    }
  }

  const upload = async (file: File | undefined) => {
    if (!file || !project) return
    setBusy('upload')
    setError('')
    try {
      await foldsmithApi.upload(`/projects/${project.id}/uploads`, file)
      await refreshProject(project)
      if (uploadRef.current) uploadRef.current.value = ''
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Upload failed.')
    } finally {
      setBusy(null)
    }
  }

  const graphNodes = useMemo(() => graph?.nodes.slice(-12) ?? [], [graph])
  const running = cycle ? !TERMINAL.has(cycle.status) : false
  const economics = shortlist?.pack.economics

  return (
    <section className="foldsmith-os" aria-label="Integrated protein design operating system">
      <header className="foldsmith-hero">
        <div><span><Network />Integrated design engine</span><h2>Foldsmith × MoleculePilot</h2><p>Sequence design cycles, agent orchestration, immutable protein commits and wet-lab prioritization connected to the structural workbench.</p></div>
        <div className="foldsmith-provider"><i className={provider?.provider === 'devin' ? 'is-live' : ''} /><strong>{provider?.provider ?? 'checking engine'}</strong><small>{provider?.openai_configured ? 'OpenAI analysis enabled' : 'deterministic analysis'}</small></div>
      </header>

      {error ? <div className="foldsmith-alert"><AlertTriangle />{error}<button onClick={() => void load()} type="button"><RefreshCw />Retry</button></div> : null}

      <div className="foldsmith-grid">
        <article className="foldsmith-card foldsmith-brief">
          <div className="foldsmith-card-title"><span><Beaker />01</span><div><h3>Research brief</h3><p>Start from FASTA/PDB/CIF evidence and a plain-language protein-design goal.</p></div></div>
          <label>Project<select value={project?.id ?? ''} onChange={(event) => { const selected = projects.find((item) => item.id === event.target.value); if (selected) void selectProject(selected) }}>{projects.map((item) => <option key={item.id} value={item.id}>{item.name}{item.is_demo ? ' · demo' : ''}</option>)}</select></label>
          <textarea aria-label="Protein design brief" onChange={(event) => setBrief(event.target.value)} rows={5} value={brief} />
          <div className="foldsmith-actions">
            <button className="foldsmith-primary" disabled={!project || running || busy === 'cycle'} onClick={() => void runCycle()} type="button"><Play />{running ? 'Cycle running' : 'Run design cycle'}</button>
            <button disabled={busy === 'seed'} onClick={() => void seedDemo()} type="button"><Database />Load GB1 demo</button>
            <label className="foldsmith-upload"><Upload />Upload evidence<input accept=".fasta,.fa,.faa,.pdb,.ent,.cif,.mmcif,.csv,.tsv" onChange={(event) => void upload(event.target.files?.[0])} ref={uploadRef} type="file" /></label>
          </div>
          {project ? <div className="foldsmith-project-stats"><span><GitBranch />{project.branches.join(', ')}</span><span>{project.commit_count} commits</span><span>{project.cycle_count} cycles</span></div> : null}
        </article>

        <article className="foldsmith-card foldsmith-swarm">
          <div className="foldsmith-card-title"><span><Cpu />02</span><div><h3>Agent swarm</h3><p>Orchestrator → sequence, structure, docking, literature and ranking roles.</p></div></div>
          {cycle ? <div className="foldsmith-cycle-line"><span className={statusTone(cycle.status)}>{cycle.status}</span><strong>Round {cycle.round}</strong><small>{cycle.acus_used}/{cycle.acu_limit} ACU</small></div> : <p className="foldsmith-empty">Run a cycle to materialize the agent plan.</p>}
          {cycle?.plan?.strategy ? <p className="foldsmith-strategy">{cycle.plan.strategy}</p> : null}
          <div className="foldsmith-agent-list">{agents.map((agent) => <div key={agent.id}><i className={statusTone(agent.status)} /><span><strong>{agent.role}</strong><small>{agent.task}</small></span><em>{agent.status}</em></div>)}</div>
        </article>

        <article className="foldsmith-card foldsmith-dag">
          <div className="foldsmith-card-title"><span><GitBranch />03</span><div><h3>Protein commit graph</h3><p>Content-addressed designs retain mutations, scores, parentage and provenance.</p></div></div>
          <div className="foldsmith-dag-track">{graphNodes.map((node, index) => <div className={node.is_head ? 'is-head' : ''} key={node.id} title={node.rationale ?? node.label ?? node.short_id}><i /><span>{node.label ?? node.short_id}</span><small>{node.mutations.filter(Boolean).join(', ') || 'parent'} · {node.branch}</small>{index < graphNodes.length - 1 ? <b /> : null}</div>)}</div>
          {!graphNodes.length ? <p className="foldsmith-empty">No protein commits yet.</p> : null}
        </article>

        <article className="foldsmith-card foldsmith-memory">
          <div className="foldsmith-card-title"><span><Activity />04</span><div><h3>Learning memory</h3><p>Append-only observations become context and exclusions for the next round.</p></div></div>
          <div className="foldsmith-timeline">{timeline.slice(0, 8).map((event) => <div key={event.id}><span>{event.kind} · {event.role}</span><p>{event.summary}</p></div>)}</div>
          {!timeline.length ? <p className="foldsmith-empty">The observation log fills during a design cycle.</p> : null}
        </article>

        <article className="foldsmith-card foldsmith-shortlist">
          <div className="foldsmith-card-title"><span><CheckCircle2 />05</span><div><h3>Wet-lab shortlist</h3><p>Ranked candidates with uncertainty, rationale, build cost and exportable order files.</p></div></div>
          {shortlist && economics ? <><div className="foldsmith-economics"><div><span>Shortlist</span><strong>{economics.shortlist_size}/{economics.candidate_pool}</strong></div><div><span>Estimated cost</span><strong>{money(economics.shortlist_cost_usd)}</strong></div><div><span>Avoided spend</span><strong>{money(economics.savings_usd)}</strong></div><div><span>Expected hits</span><strong>{economics.expected_hits}</strong></div></div><p className="foldsmith-headline">{shortlist.narrative.headline}</p><div className="foldsmith-shortlist-table">{shortlist.pack.shortlist.map((item) => <div key={item.label}><b>#{item.rank}</b><span><strong>{item.label}</strong><small>{item.mutations.filter(Boolean).join(', ') || 'parent'}</small></span><em>{item.composite_score.toFixed(3)} · {Math.round(item.confidence * 100)}%</em><p>{item.why}</p></div>)}</div><div className="foldsmith-actions">{(['csv', 'json', 'fasta'] as const).map((format) => <a href={foldsmithApi.downloadUrl(`/cycles/${cycle?.id}/export?fmt=${format}`)} key={format}><Download />{format.toUpperCase()}</a>)}</div></> : <p className="foldsmith-empty">A completed cycle produces a ranked, exportable build list.</p>}
        </article>
      </div>

      <footer className="foldsmith-boundary"><AlertTriangle /><span>Foldsmith’s sequence, developability, structure and coarse-docking scores are transparent in-silico proxies. MoleculePilot’s local Vina/OpenMM workflows are separate real compute steps. Neither replaces experimental validation or clinical review.</span><ArrowUpRight /></footer>
    </section>
  )
}
