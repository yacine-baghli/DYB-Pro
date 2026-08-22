"use client";

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE?.replace(/\/$/, "") || "http://localhost:8000";

const DEFAULT_KEY = process.env.NEXT_PUBLIC_DEMO_API_KEY || "foldsmith-demo-scientist";

export function apiKey(): string {
  if (typeof window === "undefined") return DEFAULT_KEY;
  return window.localStorage.getItem("foldsmith.apiKey") || DEFAULT_KEY;
}

export function setApiKey(key: string) {
  window.localStorage.setItem("foldsmith.apiKey", key);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(`${API_BASE}/api${path}`, {
    ...init,
    headers: { "X-API-Key": apiKey(), ...(init.headers || {}) },
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = await res.text();
    try {
      detail = JSON.stringify(JSON.parse(detail).detail ?? detail);
    } catch {
      /* plain text */
    }
    throw new Error(`${res.status}: ${detail}`);
  }
  return (await res.json()) as T;
}

export const api = {
  get: <T,>(path: string) => request<T>(path),
  post: <T,>(path: string, body?: unknown) =>
    request<T>(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    }),
  upload: async <T,>(path: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<T>(path, { method: "POST", body: form });
  },
  downloadUrl: (path: string) => `${API_BASE}/api${path}`,
};

export type Provider = {
  provider: string | null;
  devin_configured: boolean;
  devin_reachable?: boolean;
  devin_api_flavor: string;
  local_simulation_allowed: boolean;
  openai_configured: boolean;
  error?: string | null;
};

export type Project = {
  id: string;
  name: string;
  goal: string;
  target_name?: string | null;
  is_demo: boolean;
  commit_count: number;
  cycle_count: number;
  branches: string[];
  head_commit_id?: string | null;
};

export type Cycle = {
  id: string;
  project_id: string;
  status: string;
  provider?: string | null;
  round: number;
  branch: string;
  brief: string;
  summary?: string | null;
  error?: string | null;
  acu_limit: number;
  acus_used: number;
  orchestrator_session_url?: string | null;
  plan: { strategy?: string; agents?: { role: string; task: string }[] };
};

export type AgentRun = {
  id: string;
  role: string;
  task: string;
  provider: string;
  status: string;
  devin_status?: string | null;
  devin_session_url?: string | null;
  tags: string[];
  attempts: number;
  acus: number;
  acu_limit: number;
  error?: string | null;
  log: { at: string; message: string }[];
};

export type GraphNode = {
  id: string;
  short_id: string;
  label?: string | null;
  branch: string;
  message?: string | null;
  agent_role?: string | null;
  provider?: string | null;
  devin_session_url?: string | null;
  mutations: (string | null)[];
  scores: Record<string, number>;
  passed_filters: boolean;
  failed_filters: string[];
  cycle_round?: number | null;
  is_head: boolean;
  head_of?: string | null;
  rationale?: string | null;
};

export type Graph = {
  nodes: GraphNode[];
  edges: { source: string; target: string }[];
  branches: { name: string; head: string | null; head_short: string }[];
};

export type RankedCandidate = {
  label: string;
  rank: number;
  composite_score: number;
  confidence: number;
  pareto_optimal: boolean;
  passed_filters: boolean;
  failed_filters: string[];
  scores: Record<string, number>;
  uncertainty: Record<string, number>;
  why: string;
  why_not_next?: string | null;
  excluded_reason?: string | null;
};

export type ShortlistItem = {
  rank: number;
  label: string;
  sequence: string;
  mutations: (string | null)[];
  composite_score: number;
  confidence: number;
  pareto_optimal: boolean;
  construct: { vector: string; orf_length_bp: number; orf: string; expression_host: string };
  primers: { mutation: string; forward: string; reverse: string; tm_c: number }[];
  assay_plan: { assay: string; readout: string; predicted_signal: string; estimated_cost_usd: number }[];
  cost: { route: string; total_usd: number };
  why: string;
  why_not_next?: string | null;
  citations: string[];
};

export type Economics = {
  shortlist_size: number;
  candidate_pool: number;
  shortlist_cost_usd: number;
  test_everything_cost_usd: number;
  savings_usd: number;
  savings_pct: number;
  expected_hits: number;
};

export type Shortlist = {
  pack: {
    project: string;
    shortlist: ShortlistItem[];
    economics: Economics;
    risks: { label: string; notes: string[] }[];
    citations: string[];
  };
  ranked: RankedCandidate[];
  narrative: { headline: string; body?: string; source?: string };
  commits: { label: string; commit: string }[];
};

export type Commit = {
  id: string;
  short_id: string;
  project_id: string;
  branch: string;
  label: string;
  message: string;
  sequence: string;
  mutations: { mutation?: string | null }[];
  scores: Record<string, number>;
  uncertainty: Record<string, number>;
  rationale: string;
  agent_role: string;
  provider: string;
  cycle_round: number;
  created_at: string;
};

export type DaemonTask = {
  id: string;
  kind: string;
  status: string;
  commit_id?: string | null;
  coalesced_count: number;
  attempts: number;
  error?: string | null;
  created_at: string;
  run_after: string;
  processed_at?: string | null;
  event_id?: string | null;
};

export type DaemonStatus = {
  campaign_id: string;
  project_id: string;
  name: string;
  status: string;
  detail: string;
  provider: string;
  devin_session_url?: string | null;
  heartbeat_at?: string | null;
  knowledge_version: number;
  event_sequence: number;
  queue: Record<string, number>;
  queue_depth: number;
  tick_seconds: number;
  debounce_seconds: number;
  tasks: DaemonTask[];
};

export type ResearchEvent = {
  id: string;
  sequence_no: number;
  kind: string;
  trigger: string;
  role: string;
  summary: string;
  payload: Record<string, unknown>;
  skills_used: string[];
  citations: string[];
  provider: string;
  devin_session_url?: string | null;
  commit_id?: string | null;
  created_at: string;
};

export type Paper = {
  paper_key: string;
  title: string;
  doi?: string | null;
  year?: number | null;
  venue?: string | null;
  url?: string | null;
  source: string;
  citation: string;
  citation_count: number;
  relevance: number;
  extracted_metrics: { name: string; value: number; unit: string; context: string }[];
  query: string;
  first_seen_at: string;
};

export type Drift = {
  metric: string;
  n_observations: number;
  bias: number;
  slope: number;
  intercept: number;
  residual_sd: number;
  rmse: number;
  history: { residual?: number; predicted?: number; measured?: number }[];
  method: string;
  updated_at: string;
};

export type Learned = {
  campaign_id: string;
  headline: string;
  lessons: string[];
  drift: {
    metric: string;
    n: number;
    bias: number;
    rmse: number;
    first_abs_residual: number | null;
    latest_abs_residual: number | null;
    shrinking: boolean;
  }[];
  versions: {
    label: string;
    commit_id: string;
    mutations: string[];
    scores: Record<string, number>;
    measured: Record<string, number | boolean>;
  }[];
  paper_count: number;
  hypotheses: { supported: number; refuted: number; open: number };
  generated_at: string;
};

export type DigestVersion = {
  commit_id: string;
  short: string;
  label: string;
  created_at?: string | null;
  mutations: string[];
  scores: Record<string, number>;
  measured: Record<string, number | boolean>;
  labels: { kind: string; name: string; residues: number[]; note: string }[];
  provider: string;
};

export type SeedCampaignSummary = {
  campaign_id: string;
  seeded: boolean;
  reason?: string;
  versions?: { id: string; label: string }[];
  papers?: number;
  drift_metrics?: Record<string, { n: number; bias: number; rmse: number }>;
  lab_bias?: Record<string, number>;
  daemon: DaemonStatus;
};

export type CampaignOverview = {
  campaign: {
    id: string;
    project_id: string;
    name: string;
    question: string;
    knowledge_version: number;
    daemon_status: string;
  };
  daemon: DaemonStatus;
  digest: {
    version_count: number;
    paper_count: number;
    result_count: number;
    versions: DigestVersion[];
    head: DigestVersion | null;
    drift: { metric: string; n: number; bias: number; rmse: number }[];
  };
  learned: Learned;
  proposal: Proposal | null;
  events: ResearchEvent[];
};

export type LabelNode = {
  id: string;
  kind: string;
  name: string;
  residues: number[];
  note: string;
  version: number;
  superseded: boolean;
  created_at?: string | null;
  refinements: LabelNode[];
};

export type LabelsResponse = {
  commit_id: string;
  sequence_length: number;
  labels: Label[];
  tree: LabelNode[];
};

export type MetricDefinitionOut = {
  name: string;
  unit: string;
  higher_is_better: boolean;
  assay: string;
  assay_sd: number;
  sd_kind: string;
  pass_rule: string;
  skill: string;
  citations: string[];
};

export type RiskReport = {
  commit_id: string;
  predictions: Record<string, Prediction>;
  skills_used: string[];
  risk: { risks: Risk[]; failure_modes: string[] };
};

export type Label = {
  id: string;
  kind: string;
  name: string;
  residues: number[];
  note: string;
  version: number;
  parent_label_id?: string | null;
  superseded_by?: string | null;
  created_at: string;
};

export type Prediction = {
  value: number | boolean | null;
  sd: number;
  unit: string;
  method: string;
  skill: string;
  calibrated?: boolean;
};

export type Risk = { risk: string; level: string; detail: string; mitigation: string };

export type WetlabPlan = {
  id: string;
  commit_id: string;
  status: string;
  risk: { risks: Risk[]; failure_modes: string[] };
  predictions: Record<string, Prediction>;
  constructs: {
    label: string;
    vector: string;
    orf: string;
    expression_host: string;
    route: string;
    notes: string;
    build_cost_usd: number;
  }[];
  assays: { assay: string; measures: string[]; cost_usd: number; days: number; readout: string }[];
  controls: { control: string; why: string }[];
  thresholds: { metric: string; accept: string; reject: string }[];
  failure_modes: string[];
  total_cost_usd: number;
  information_per_usd: number;
  rationale: string;
  skills_used: string[];
  citations: string[];
  provider: string;
};

export type WetlabResult = {
  id: string;
  commit_id: string;
  plan_id?: string | null;
  source: string;
  construct_label: string;
  measurements: { metric: string; value: number | boolean | null; unit: string; assay: string; passed?: boolean | null }[];
  residuals: Record<string, { predicted: number; measured: number; residual: number; z?: number }>;
  error_model: { description: string; seed?: number | null };
  notes: string;
  operator: string;
  created_at: string;
};

export type Proposal = {
  proposed: {
    label: string;
    mutations: string[];
    sequence: string;
    rationale: string;
    scores: Record<string, number>;
    developability_index?: number | null;
    predicted_wetlab: Record<string, Prediction>;
    predicted_delta: Record<string, number>;
    citations: string[];
  };
  target_metric: string;
  why_this_metric: string;
  ranking: { label: string; score: number }[];
  considered: { label: string; mutations: string[]; passed_filters: boolean; rationale: string }[];
  excluded_by_history: string[];
  protected_residues: number[];
  skills_used: string[];
};

export type Observation = {
  id: string;
  role: string;
  kind: string;
  summary: string;
  cycle_id?: string | null;
  payload: Record<string, unknown>;
  created_at: string;
};
