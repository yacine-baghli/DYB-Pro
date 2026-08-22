'use client'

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
    <section className="b3-design-os" aria-label="Protein design operating system">
      <header className="b3-design-command">
        <select aria-label="Project" value={project?.id ?? ''} onChange={(event) => { const selected = projects.find((item) => item.id === event.target.value); if (selected) void selectProject(selected) }}>{projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
        <textarea aria-label="Protein design brief" onChange={(event) => setBrief(event.target.value)} placeholder="Design objective" rows={1} value={brief} />
        <button className="is-primary" disabled={!project || running || busy === 'cycle'} onClick={() => void runCycle()} type="button">{running ? 'Running' : 'Run'}</button>
        <details className="b4-design-setup">
          <summary>Setup</summary>
          <div>
            <button disabled={busy === 'seed'} onClick={() => void seedDemo()} type="button">Demo</button>
            <label className="b3-design-upload">Import<input accept=".fasta,.fa,.faa,.pdb,.ent,.cif,.mmcif,.csv,.tsv" onChange={(event) => void upload(event.target.files?.[0])} ref={uploadRef} type="file" /></label>
            <span className="b3-engine"><i className={provider?.provider === 'devin' ? 'is-live' : ''} />{provider?.provider ?? 'checking'}</span>
          </div>
        </details>
      </header>

      {error ? <div className="b3-design-error">{error}<button onClick={() => void load()} type="button">Retry</button></div> : null}

      <div className="b3-design-grid">
        <article className="b3-design-agents">
          <header><strong>Cycle</strong>{cycle ? <><span className={statusTone(cycle.status)}>{cycle.status}</span><code>{cycle.round}</code></> : null}</header>
          <div>{agents.map((agent) => <div key={agent.id} title={agent.task}><i className={statusTone(agent.status)} /><strong>{agent.role}</strong><span>{agent.status}</span></div>)}</div>
          {!agents.length ? <p>Idle</p> : null}
        </article>

        <article className="b3-design-graph">
          <header><strong>Versions</strong><span>{project?.commit_count ?? 0}</span></header>
          <div>{graphNodes.map((node, index) => <div className={node.is_head ? 'is-head' : ''} key={node.id} title={node.rationale ?? node.label ?? node.short_id}><i /><strong>{node.label ?? node.short_id}</strong><small>{node.mutations.filter(Boolean).join(', ') || 'parent'}</small>{index < graphNodes.length - 1 ? <b /> : null}</div>)}</div>
          {!graphNodes.length ? <p>Empty</p> : null}
        </article>

        <article className="b3-design-memory">
          <header><strong>Memory</strong><span>{timeline.length}</span></header>
          <div>{timeline.slice(0, 7).map((event) => <p key={event.id} title={event.summary}><span>{event.role}</span>{event.summary}</p>)}</div>
          {!timeline.length ? <p>Empty</p> : null}
        </article>

        <article className="b3-design-lab">
          <header><strong>Lab</strong>{economics ? <span>{money(economics.shortlist_cost_usd)}</span> : null}</header>
          {shortlist && economics ? <><div className="b3-lab-metrics"><span>{economics.shortlist_size}/{economics.candidate_pool}</span><span>{money(economics.savings_usd)} saved</span><span>{economics.expected_hits} hits</span></div><div className="b3-lab-list">{shortlist.pack.shortlist.map((item) => <div key={item.label} title={item.why}><b>{item.rank}</b><strong>{item.label}</strong><code>{item.mutations.filter(Boolean).join(', ') || 'parent'}</code><span>{item.composite_score.toFixed(3)}</span></div>)}</div><footer>{(['csv', 'json', 'fasta'] as const).map((format) => <a href={foldsmithApi.downloadUrl(`/cycles/${cycle?.id}/export?fmt=${format}`)} key={format}>{format.toUpperCase()}</a>)}</footer></> : <p>Pending</p>}
        </article>
      </div>
    </section>
  )
}
