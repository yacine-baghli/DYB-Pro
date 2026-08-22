'use client'

const API_BASE = '/api/foldsmith'

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, { ...init, cache: 'no-store' })
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as { detail?: unknown; message?: string } | null
    throw new Error(payload?.message ?? String(payload?.detail ?? `Foldsmith request failed (${response.status}).`))
  }
  return response.json() as Promise<T>
}

export const foldsmithApi = {
  get: <T,>(path: string) => request<T>(path),
  post: <T,>(path: string, body?: unknown) => request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }),
  upload: <T,>(path: string, file: File) => {
    const form = new FormData()
    form.append('file', file)
    return request<T>(path, { method: 'POST', body: form })
  },
  downloadUrl: (path: string) => `${API_BASE}${path}`,
}

export type FoldsmithProvider = {
  provider: string | null
  devin_configured: boolean
  local_simulation_allowed: boolean
  openai_configured: boolean
  error?: string | null
}

export type FoldsmithProject = {
  id: string
  name: string
  goal: string
  target_name?: string | null
  is_demo: boolean
  commit_count: number
  cycle_count: number
  branches: string[]
}

export type FoldsmithCycle = {
  id: string
  project_id: string
  status: string
  provider?: string | null
  round: number
  brief: string
  summary?: string | null
  error?: string | null
  acu_limit: number
  acus_used: number
  plan: { strategy?: string }
}

export type FoldsmithAgent = {
  id: string
  role: string
  task: string
  provider: string
  status: string
  attempts: number
  acus: number
  acu_limit: number
  error?: string | null
  log: Array<{ at: string; message: string }>
}

export type FoldsmithGraph = {
  nodes: Array<{
    id: string
    short_id: string
    label?: string | null
    branch: string
    mutations: Array<string | null>
    scores: Record<string, number>
    passed_filters: boolean
    is_head: boolean
    rationale?: string | null
  }>
  edges: Array<{ source: string; target: string }>
  branches: Array<{ name: string; head: string | null; head_short: string }>
}

export type FoldsmithObservation = {
  id: string
  role: string
  kind: string
  summary: string
  created_at: string
}

export type FoldsmithShortlist = {
  pack: {
    shortlist: Array<{
      rank: number
      label: string
      mutations: Array<string | null>
      composite_score: number
      confidence: number
      why: string
      cost: { total_usd: number }
    }>
    economics: {
      shortlist_size: number
      candidate_pool: number
      shortlist_cost_usd: number
      test_everything_cost_usd: number
      savings_usd: number
      savings_pct: number
      expected_hits: number
    }
  }
  narrative: { headline: string; body?: string; source?: string }
}
