'use client'

import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Atom,
  Brain,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Database,
  Dna,
  Download,
  ExternalLink,
  FlaskConical,
  GitBranch,
  Grid2X2,
  History,
  Info,
  LayoutDashboard,
  Lock,
  Network,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  SlidersHorizontal,
  Sparkles,
  Workflow,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import {
  analyzeSmiles,
  EXPLORATORY_NOTICE,
  rankExampleCandidates,
  type MoleculeAnalysis,
} from '@/lib/chemistry'
import {
  AI_MODELS,
  AI_SKILLS,
  DEFAULT_AI_MODEL,
  DEFAULT_AI_SKILL,
  isAiModelId,
  isAiSkillId,
  type AiModelId,
  type AiSkillId,
  type AiWorkspaceAction,
} from '@/lib/ai-config'
import { ProteinHistoryDrawer } from '@/components/protein-history-drawer'
import {
  BUNDLED_COORDINATE_HASHES,
  DEFAULT_PROTEIN_VIEWER_SETTINGS,
  PROTEIN_REPOSITORY_STORAGE_KEY,
  checkoutProteinVersion,
  commitProteinSnapshot,
  createDefaultProteinRepository,
  createProteinBranch,
  getProteinVersion,
  isProteinRepository,
  revertToProteinVersion,
  shortVersionId,
  switchProteinBranch,
  tagProteinVersion,
  type ProteinSceneMode,
  type ProteinSnapshot,
  type ProteinViewerSettings,
} from '@/lib/protein-versioning'
import type { PdbEditStats } from '@/lib/pdb-editing'
import type { ComputeJobResult } from '@/lib/compute'
import { MolstarViewer } from '@/components/molstar-viewer'
import { FoldsmithDesignOs } from '@/components/foldsmith-design-os'
import {
  parsePdbResidueInventory,
  summarizePdbResidueInventory,
  type MolecularSelection,
} from '@/lib/pdb-context'

type ViewId = 'workspace' | 'structure' | 'target' | 'campaign' | 'design' | 'catalog'
type ChatRole = 'assistant' | 'user'
type ChatMessage = { id: string; role: ChatRole; content: string; actions?: AiWorkspaceAction[]; model?: string }
type ToastTone = 'success' | 'error'
type Toast = { message: string; tone: ToastTone } | null

type TargetMetadata = {
  pdbId: string
  title: string | null
  method: string | null
  resolutionAngstroms: number | null
  depositionDate: string | null
  citation: {
    title: string | null
    journal: string | null
    year: number | null
    doi: string | null
    pubmedId: number | null
    authors: string[]
  } | null
  organism: string | null
  sourceUrl: string
  retrievalNote: string | null
}

type LocalCandidate = {
  rank: number
  name: string
  smiles: string
  similarity: number
  designScore: number
  note: string
}

type StructureRevision = {
  basePdbId: string
  structureUrl: string
  coordinateSha256: string
  operations: string[]
  descriptions: string[]
  warnings: string[]
  after: PdbEditStats
}

const initialSmiles = 'CC(=O)Oc1ccccc1C(=O)O'
// Bump this key when defaults intentionally change so existing local sessions do
// not silently keep an older default model forever.
const AI_PREFERENCES_STORAGE_KEY = 'moleculepilot:ai-preferences:v3'

const viewItems: Array<{ id: ViewId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'workspace', label: 'Workspace', icon: LayoutDashboard },
  { id: 'structure', label: 'Compound', icon: FlaskConical },
  { id: 'target', label: 'Target', icon: Dna },
  { id: 'campaign', label: 'Campaign', icon: Workflow },
  { id: 'design', label: 'Design OS', icon: Network },
  { id: 'catalog', label: 'Tool catalog', icon: Grid2X2 },
]

const quickPrompts = [
  'Prepare this protein locally at pH 7.4 with PDBFixer, including explicit hydrogens.',
  'Dock the current SMILES into the deposited STI site with Vina exhaustiveness 8 and return 9 poses.',
  'Run 2,500 steps of local OpenMM dynamics at 300 K and analyze RMSD.',
  'Search PubChem for imatinib and return records with clear provenance.',
]

const toolCards: Array<{
  name: string
  description: string
  mode: 'local' | 'ai' | 'external'
  action?: ViewId
  icon: typeof Atom
}> = [
  {
    name: 'Structure inspection',
    description: 'Parse a SMILES string into an exploratory 2D sketch, formula, and descriptor summary locally.',
    mode: 'local',
    action: 'structure',
    icon: Atom,
  },
  {
    name: 'Local candidate triage',
    description: 'Compare a small deterministic example set using an explicitly non-binding heuristic.',
    mode: 'local',
    action: 'campaign',
    icon: SlidersHorizontal,
  },
  {
    name: 'PDB metadata brief',
    description: 'Retrieve public RCSB structure metadata and retain a clear external-data provenance trail.',
    mode: 'local',
    action: 'target',
    icon: Database,
  },
  {
    name: 'AI research explainer',
    description: 'Use a server-side OpenAI response to explain selected local results and frame next questions.',
    mode: 'ai',
    action: 'workspace',
    icon: Brain,
  },
  {
    name: 'Docking & pose validation',
    description: 'Run Meeko receptor/ligand preparation and seeded AutoDock Vina locally; export scored PDBQT/SDF poses.',
    mode: 'local',
    action: 'workspace',
    icon: CircleDashed,
  },
  {
    name: 'Molecular dynamics',
    description: 'Run bounded protein-only OpenMM dynamics locally and analyze the trajectory with MDAnalysis.',
    mode: 'local',
    action: 'workspace',
    icon: Activity,
  },
  {
    name: 'Protein preparation',
    description: 'Use PDBFixer and OpenMM to replace standard noncanonical residues and add missing atoms and hydrogens.',
    mode: 'local',
    action: 'workspace',
    icon: Dna,
  },
  {
    name: 'Public database search',
    description: 'Search the official RCSB PDB, PubChem, and ChEMBL APIs without a paid API key.',
    mode: 'local',
    action: 'workspace',
    icon: Database,
  },
  {
    name: 'Rigid-body transforms',
    description: 'Rotate and translate a ligand, residue, chain, or the complete coordinate model around its selected centroid.',
    mode: 'local',
    action: 'workspace',
    icon: Workflow,
  },
  {
    name: 'Atom coordinate editor',
    description: 'Add, delete, move, or place a selected atom by serial number with immutable coordinate provenance.',
    mode: 'local',
    action: 'workspace',
    icon: Atom,
  },
  {
    name: 'Ligand environment shells',
    description: 'Keep or visualize whole residues in a precise 2–15 Å shell around the selected ligand.',
    mode: 'local',
    action: 'workspace',
    icon: CircleDashed,
  },
  {
    name: 'Protein branching',
    description: 'Commit, tag, branch, compare, inspect, and non-destructively revert coordinate revisions.',
    mode: 'local',
    action: 'workspace',
    icon: GitBranch,
  },
]

function makeId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`
}

function round(value: number, digits = 0) {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

function formatDescriptor(value: number | null | undefined, suffix = '') {
  return typeof value === 'number' && Number.isFinite(value) ? `${round(value, 2)}${suffix}` : '—'
}

function formatAiAction(action: AiWorkspaceAction) {
  if (action.type === 'set_scene') return `Scene → ${action.value}`
  if (action.type === 'set_visibility') return `Visibility → ${action.value.replace(':', ' ')}`
  if (action.type === 'focus_selection') return `Focus → ${action.value.replaceAll('_', ' / ')}`
  if (action.type === 'set_representation') return `Representation → ${action.value}`
  if (action.type === 'set_distance_shell') return `Ligand shell → ${action.value.replace(':', '–')} Å`
  if (action.type === 'focus_bonds') return `Bond focus → ${action.value.replaceAll('_', ' / ').toUpperCase()}`
  if (action.type === 'set_bond_style') return `Bonds → ${action.value}`
  if (action.type === 'set_ligand_style') return `Ligand → ${action.value}`
  if (action.type === 'set_cloud') return `Cloud → ${action.value}`
  if (action.type === 'isolate_ligand') return `Ligand isolated · cloud ${action.value}`
  if (action.type === 'reset_scene') return 'Scene reset'
  if (action.type === 'apply_structure_edit') return `Coordinates → ${action.value.replaceAll('_', ' ')}`
  if (action.type === 'run_local_tool') return `Local compute → ${action.value.replaceAll(':', ' · ')}`
  if (action.type === 'search_database') return `Database → ${action.value}`
  if (action.type === 'open_view') return `Opened ${action.value}`
  return `Committed “${action.value}”`
}

function classForElement(element: string) {
  const key = element.toLowerCase()
  if (key === 'c') return 'node-c'
  if (key === 'n') return 'node-n'
  if (key === 'o') return 'node-o'
  if (key === 's') return 'node-s'
  if (key === 'f' || key === 'cl' || key === 'br') return 'node-f'
  return 'node-other'
}

function MoleculeSketch({ analysis }: { analysis: MoleculeAnalysis }) {
  if (!analysis.valid) {
    return (
      <div className="empty-stage">
        <AlertTriangle />
        <p>Enter a valid SMILES string to see an exploratory structure sketch.</p>
      </div>
    )
  }

  const { sketch } = analysis
  const nodesByIndex = new Map(sketch.nodes.map((node) => [node.index, node]))

  return (
    <svg viewBox={`0 0 ${sketch.width} ${sketch.height}`} role="img" aria-label="Exploratory molecular structure sketch">
      {sketch.bonds.map((bond, index) => {
        const from = nodesByIndex.get(bond.from)
        const to = nodesByIndex.get(bond.to)
        if (!from || !to) return null
        return (
          <line
            className={`molecule-bond ${bond.order > 1 ? 'is-double' : ''}`}
            key={`${bond.from}-${bond.to}-${index}`}
            x1={from.x}
            x2={to.x}
            y1={from.y}
            y2={to.y}
          />
        )
      })}
      {sketch.nodes.map((node) => (
        <g className={`molecule-node ${classForElement(node.element)}`} key={node.index} transform={`translate(${node.x} ${node.y})`}>
          <circle r="18" />
          <text>{node.label}</text>
        </g>
      ))}
    </svg>
  )
}

function Metric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="metric">
      <span>{label}</span>
      <strong>{value}</strong>
      {detail ? <small>{detail}</small> : null}
    </div>
  )
}

function JuniorTooltip({ label, text }: { label: string; text: string }) {
  return <span aria-label={`${label}: ${text}`} className="junior-tooltip" data-tooltip={text} role="note" tabIndex={0}><Info /></span>
}

function PanelTitle({
  icon: Icon,
  title,
  subtitle,
}: {
  icon: typeof Atom
  title: string
  subtitle?: string
}) {
  return (
    <div className="panel-title">
      <Icon />
      <div>
        <h2>{title}</h2>
        {subtitle ? <p>{subtitle}</p> : null}
      </div>
    </div>
  )
}

export function MoleculeWorkbench() {
  const [activeView, setActiveView] = useState<ViewId>('workspace')
  const [smiles, setSmiles] = useState(initialSmiles)
  const [pdbId, setPdbId] = useState('1IEP')
  const [target, setTarget] = useState<TargetMetadata | null>(null)
  const [targetState, setTargetState] = useState<'idle' | 'loading' | 'error'>('idle')
  const [targetError, setTargetError] = useState('')
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'Ready.',
    },
  ])
  const [assistantInput, setAssistantInput] = useState('')
  const [includeSmiles, setIncludeSmiles] = useState(false)
  const [assistantState, setAssistantState] = useState<'idle' | 'sending'>('idle')
  const [localRunState, setLocalRunState] = useState<'idle' | 'running'>('idle')
  const [toast, setToast] = useState<Toast>(null)
  const [sortDescending, setSortDescending] = useState(true)
  const [sceneMode, setSceneMode] = useState<ProteinSceneMode>('complex')
  const [viewerSettings, setViewerSettings] = useState<ProteinViewerSettings>({ ...DEFAULT_PROTEIN_VIEWER_SETTINGS })
  const [structureRevision, setStructureRevision] = useState<StructureRevision | null>(null)
  const [lastComputeJob, setLastComputeJob] = useState<ComputeJobResult | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [proteinRepository, setProteinRepository] = useState(createDefaultProteinRepository)
  const [proteinHistoryHydrated, setProteinHistoryHydrated] = useState(false)
  const [selectedModel, setSelectedModel] = useState<AiModelId>(DEFAULT_AI_MODEL)
  const [selectedSkill, setSelectedSkill] = useState<AiSkillId>(DEFAULT_AI_SKILL)
  const [aiActionsEnabled, setAiActionsEnabled] = useState(true)
  const [aiPreferencesHydrated, setAiPreferencesHydrated] = useState(false)
  const [molecularSelection, setMolecularSelection] = useState<MolecularSelection | null>(null)
  const [residueInventory, setResidueInventory] = useState('')

  const analysis = useMemo(() => analyzeSmiles(smiles), [smiles])
  const candidates = useMemo(
    () => rankExampleCandidates(analysis.valid ? analysis.normalized : initialSmiles) as LocalCandidate[],
    [analysis.valid, analysis.normalized],
  )
  const sortedCandidates = useMemo(
    () => [...candidates].sort((a, b) => (sortDescending ? b.designScore - a.designScore : a.designScore - b.designScore)),
    [candidates, sortDescending],
  )
  const visibleProteinId = pdbId.trim().toUpperCase() === '1CRN' ? '1CRN' : '1IEP'
  const currentProteinSnapshot = useMemo<ProteinSnapshot>(() => {
    const isCrambin = visibleProteinId === '1CRN'
    const activeRevision = structureRevision?.basePdbId === visibleProteinId ? structureRevision : null
    const computeTool = activeRevision?.operations.find((operation) => operation.startsWith('compute:'))?.split(':')[1]
    const computedTitle = computeTool === 'dock' ? 'AutoDock Vina complex' : computeTool === 'md' ? 'OpenMM final frame' : computeTool === 'prepare_protein' ? 'PDBFixer prepared protein' : computeTool === 'prepare_ligand' ? 'RDKit prepared ligand' : null
    const activeLigandId = computeTool === 'dock' ? 'LIG Z:1' : computeTool === 'prepare_ligand' ? 'Prepared ligand' : computeTool === 'prepare_protein' || computeTool === 'md' ? null : isCrambin ? null : 'STI 201'
    return {
      pdbId: visibleProteinId,
      structureUrl: activeRevision?.structureUrl ?? (isCrambin ? '/structures/1CRN.pdb' : '/structures/1IEP.pdb'),
      structureTitle: computedTitle ?? `${isCrambin ? 'Crambin · experimental reference' : 'c-Abl kinase domain in complex with STI-571'}${activeRevision ? ' · derived revision' : ''}`,
      coordinateSha256: activeRevision?.coordinateSha256 ?? BUNDLED_COORDINATE_HASHES[visibleProteinId],
      chainId: isCrambin ? null : 'A',
      ligandId: activeLigandId,
      sceneMode: isCrambin && sceneMode === 'pocket' ? 'complex' : sceneMode,
      siteRadiusAngstroms: isCrambin ? null : viewerSettings.focusSelection === 'distance_shell' ? viewerSettings.distanceMaxAngstroms : 5,
      smilesContext: smiles,
      viewerSettings,
      editOperations: activeRevision?.operations ?? [],
      atomCount: activeRevision?.after.atoms ?? (isCrambin ? undefined : 4710),
      waterCount: activeRevision?.after.waters ?? (isCrambin ? undefined : 172),
      hydrogenCount: activeRevision?.after.hydrogens ?? (isCrambin ? undefined : 0),
    }
  }, [sceneMode, smiles, structureRevision, viewerSettings, visibleProteinId])

  useEffect(() => {
    let active = true
    void fetch(currentProteinSnapshot.structureUrl)
      .then((response) => {
        if (!response.ok) throw new Error('Could not read the current coordinate inventory.')
        return response.text()
      })
      .then((pdb) => {
        if (!active) return
        const inventory = parsePdbResidueInventory(pdb)
        setResidueInventory(summarizePdbResidueInventory(inventory))
        setMolecularSelection((current) => current && inventory.some((item) => (
          item.chain === current.chain
          && item.residueName === current.residueName
          && item.residueNumber === current.residueNumber
        )) ? current : null)
      })
      .catch(() => {
        if (active) setResidueInventory('')
      })
    return () => { active = false }
  }, [currentProteinSnapshot.structureUrl])

  const showToast = useCallback((message: string, tone: ToastTone = 'success') => {
    setToast({ message, tone })
    window.setTimeout(() => setToast(null), 3500)
  }, [])

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem('moleculepilot:session')
      if (!stored) return
      const parsed = JSON.parse(stored) as { smiles?: string; pdbId?: string }
      if (typeof parsed.smiles === 'string' && parsed.smiles.trim()) setSmiles(parsed.smiles)
      if (typeof parsed.pdbId === 'string' && parsed.pdbId.trim()) setPdbId(parsed.pdbId)
    } catch {
      // A broken optional local session should never block the workspace.
    }
  }, [])

  const applyProteinSnapshot = useCallback((snapshot: ProteinSnapshot) => {
    setPdbId(snapshot.pdbId)
    setSmiles(snapshot.smilesContext)
    setSceneMode(snapshot.sceneMode)
    setViewerSettings({ ...DEFAULT_PROTEIN_VIEWER_SETTINGS, ...snapshot.viewerSettings })
    setStructureRevision(snapshot.editOperations?.length ? {
      basePdbId: snapshot.pdbId,
      structureUrl: snapshot.structureUrl,
      coordinateSha256: snapshot.coordinateSha256,
      operations: snapshot.editOperations,
      descriptions: snapshot.editOperations,
      warnings: [],
      after: {
        atoms: snapshot.atomCount ?? 0,
        proteinAtoms: 0,
        heteroAtoms: 0,
        waters: snapshot.waterCount ?? 0,
        hydrogens: snapshot.hydrogenCount ?? 0,
        chains: snapshot.chainId ? [snapshot.chainId] : [],
        ligandResidues: snapshot.ligandId ? [snapshot.ligandId] : [],
      },
    } : null)
    setActiveView('workspace')
  }, [])

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(PROTEIN_REPOSITORY_STORAGE_KEY)
      if (!stored) {
        const initialRepository = createDefaultProteinRepository()
        const head = getProteinVersion(initialRepository, initialRepository.checkedOutVersionId)
        if (head) applyProteinSnapshot(head.snapshot)
        return
      }
      const parsed: unknown = JSON.parse(stored)
      if (!isProteinRepository(parsed)) return
      setProteinRepository(parsed)
      const checkedOut = getProteinVersion(parsed, parsed.checkedOutVersionId)
      if (checkedOut) applyProteinSnapshot(checkedOut.snapshot)
    } catch {
      // Keep a valid seeded repository if optional browser history is malformed.
    } finally {
      setProteinHistoryHydrated(true)
    }
  }, [applyProteinSnapshot])

  useEffect(() => {
    if (!proteinHistoryHydrated) return
    window.localStorage.setItem(PROTEIN_REPOSITORY_STORAGE_KEY, JSON.stringify(proteinRepository))
  }, [proteinHistoryHydrated, proteinRepository])

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(AI_PREFERENCES_STORAGE_KEY)
      if (!stored) return
      const parsed = JSON.parse(stored) as { model?: unknown; skill?: unknown; actionsEnabled?: unknown }
      if (isAiModelId(parsed.model)) setSelectedModel(parsed.model)
      if (isAiSkillId(parsed.skill)) setSelectedSkill(parsed.skill)
      if (typeof parsed.actionsEnabled === 'boolean') setAiActionsEnabled(parsed.actionsEnabled)
    } catch {
      // Invalid optional preferences fall back to safe defaults.
    } finally {
      setAiPreferencesHydrated(true)
    }
  }, [])

  useEffect(() => {
    if (!aiPreferencesHydrated) return
    window.localStorage.setItem(AI_PREFERENCES_STORAGE_KEY, JSON.stringify({
      model: selectedModel,
      skill: selectedSkill,
      actionsEnabled: aiActionsEnabled,
    }))
  }, [aiActionsEnabled, aiPreferencesHydrated, selectedModel, selectedSkill])

  const runLocalAnalysis = () => {
    setLocalRunState('running')
    window.setTimeout(() => {
      setLocalRunState('idle')
      if (analysis.valid) {
        showToast('Local exploratory summary refreshed.')
      } else {
        showToast(analysis.error ?? 'Fix the SMILES string before analyzing it.', 'error')
      }
    }, 480)
  }

  const resetWorkspace = () => {
    setSmiles(initialSmiles)
    setPdbId('1IEP')
    setTarget(null)
    setMessages((current) => current.slice(0, 1))
    setAssistantInput('')
    setViewerSettings({ ...DEFAULT_PROTEIN_VIEWER_SETTINGS })
    setStructureRevision(null)
    setLastComputeJob(null)
    setMolecularSelection(null)
    setActiveView('workspace')
    showToast('Started a fresh local workspace.')
  }

  const saveWorkspace = () => {
    window.localStorage.setItem('moleculepilot:session', JSON.stringify({ smiles, pdbId, savedAt: new Date().toISOString() }))
    showToast('Workspace saved in this browser only.')
  }

  const exportReport = () => {
    const report = [
      '# MoleculePilot local report',
      '',
      `Generated: ${new Date().toLocaleString()}`,
      '',
      '## Scope',
      EXPLORATORY_NOTICE,
      '',
      '## Structure input',
      `SMILES: ${analysis.valid ? analysis.normalized : smiles}`,
      '',
      '## Local summary',
      `- Formula: ${analysis.valid ? analysis.formula : 'Unavailable'}`,
      `- Approximate molecular weight: ${analysis.valid ? `${formatDescriptor(analysis.molecularWeight)} g/mol` : 'Unavailable'}`,
      `- Heavy atoms: ${analysis.valid ? analysis.heavyAtoms : 'Unavailable'}`,
      `- H-bond donors / acceptors: ${analysis.valid ? `${analysis.hBondDonors} / ${analysis.hBondAcceptors}` : 'Unavailable'}`,
      `- Exploratory drug-likeness heuristic: ${analysis.valid ? `${analysis.drugLikeness}/100` : 'Unavailable'}`,
      '',
      '## Cautions',
      ...(analysis.valid ? analysis.flags.map((flag) => `- ${flag.message}`) : [analysis.error ?? 'SMILES input was not valid.']),
    ].join('\n')
    const url = URL.createObjectURL(new Blob([report], { type: 'text/markdown;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'moleculepilot-local-report.md'
    anchor.click()
    URL.revokeObjectURL(url)
    showToast('Downloaded a Markdown report.')
  }

  const commitProteinState = useCallback((message: string) => {
    setProteinRepository((current) => commitProteinSnapshot(current, currentProteinSnapshot, message))
    showToast('Committed an immutable protein snapshot to local history.')
  }, [currentProteinSnapshot, showToast])

  const checkoutProteinState = useCallback((versionId: string) => {
    const version = getProteinVersion(proteinRepository, versionId)
    if (!version) return
    setProteinRepository((current) => checkoutProteinVersion(current, versionId))
    applyProteinSnapshot(version.snapshot)
    showToast(`Viewing protein snapshot ${shortVersionId(versionId)}.`)
  }, [applyProteinSnapshot, proteinRepository, showToast])

  const revertProteinState = useCallback((versionId: string) => {
    const version = getProteinVersion(proteinRepository, versionId)
    if (!version) return
    setProteinRepository((current) => revertToProteinVersion(current, versionId))
    applyProteinSnapshot(version.snapshot)
    showToast(`Reverted as a new commit; earlier history remains intact.`)
  }, [applyProteinSnapshot, proteinRepository, showToast])

  const createBranchFromVersion = useCallback((name: string, versionId: string) => {
    const version = getProteinVersion(proteinRepository, versionId)
    if (!version) return
    setProteinRepository((current) => createProteinBranch(current, name, versionId))
    applyProteinSnapshot(version.snapshot)
    showToast('Created and switched to a local protein branch.')
  }, [applyProteinSnapshot, proteinRepository, showToast])

  const switchBranch = useCallback((branch: string) => {
    const versionId = proteinRepository.branches[branch]
    const version = versionId ? getProteinVersion(proteinRepository, versionId) : null
    if (!version) return
    setProteinRepository((current) => switchProteinBranch(current, branch))
    applyProteinSnapshot(version.snapshot)
    showToast(`Switched to ${branch}.`)
  }, [applyProteinSnapshot, proteinRepository, showToast])

  const tagProteinState = useCallback((versionId: string, tag: string) => {
    setProteinRepository((current) => tagProteinVersion(current, versionId, tag))
    showToast('Added a local version tag.')
  }, [showToast])

  const exportProteinHistory = useCallback(() => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(proteinRepository, null, 2)], { type: 'application/json;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${proteinRepository.name}-history.json`
    anchor.click()
    URL.revokeObjectURL(url)
    showToast('Exported the complete protein timeline as JSON.')
  }, [proteinRepository, showToast])

  const loadTarget = async () => {
    const normalized = pdbId.trim().toUpperCase()
    setTargetState('loading')
    setTargetError('')
    try {
      const response = await fetch(`/api/target?pdbId=${encodeURIComponent(normalized)}`)
      const payload = (await response.json()) as TargetMetadata & { error?: string }
      if (!response.ok) throw new Error(payload.error || 'Could not retrieve PDB metadata.')
      setTarget(payload)
      setPdbId(payload.pdbId)
      showToast(`Loaded public RCSB metadata for ${payload.pdbId}.`)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not retrieve PDB metadata.'
      setTargetError(message)
      setTarget(null)
      showToast(message, 'error')
    } finally {
      setTargetState('idle')
    }
  }

  const applyAiWorkspaceActions = useCallback(async (actions: AiWorkspaceAction[]) => {
    if (!actions.length) return []
    let nextSettings = { ...viewerSettings }
    let nextSnapshot = { ...currentProteinSnapshot, viewerSettings: nextSettings }
    let nextRevision: StructureRevision | null = structureRevision
    const coordinateDescriptions: string[] = []
    let requestedCommitMessage = ''
    const executionNotes: string[] = []
    let applied = 0

    for (const action of actions) {
      if (action.type === 'set_scene' && ['complex', 'pocket', 'surface'].includes(action.value)) {
        const nextMode = action.value as ProteinSceneMode
        if (nextSnapshot.pdbId === '1CRN' && nextMode === 'pocket') continue
        nextSnapshot = { ...nextSnapshot, sceneMode: nextMode }
        setSceneMode(nextMode)
        setActiveView('workspace')
        applied += 1
      }
      if (action.type === 'set_visibility') {
        const [subject, visibility] = action.value.split(':')
        const visible = visibility === 'on'
        if (subject === 'waters') nextSettings = { ...nextSettings, waterVisible: visible }
        else if (subject === 'protein') nextSettings = { ...nextSettings, proteinVisible: visible }
        else if (subject === 'ligand') nextSettings = { ...nextSettings, ligandVisible: visible }
        else if (subject === 'site') nextSettings = { ...nextSettings, siteVisible: visible }
        else continue
        nextSnapshot = { ...nextSnapshot, viewerSettings: nextSettings }
        applied += 1
      }
      if (action.type === 'focus_selection' && ['all', 'site', 'ligand', 'waters', 'oxygen', 'carbon', 'oxygen_carbon'].includes(action.value)) {
        nextSettings = { ...nextSettings, focusSelection: action.value as ProteinViewerSettings['focusSelection'] }
        nextSnapshot = { ...nextSnapshot, viewerSettings: nextSettings }
        setActiveView('workspace')
        applied += 1
      }
      if (action.type === 'set_representation' && ['cartoon', 'surface', 'sticks'].includes(action.value)) {
        nextSettings = { ...nextSettings, proteinRepresentation: action.value as ProteinViewerSettings['proteinRepresentation'] }
        nextSnapshot = { ...nextSnapshot, viewerSettings: nextSettings }
        applied += 1
      }
      if (action.type === 'set_distance_shell') {
        const [min, max] = action.value.split(':').map(Number)
        if (Number.isFinite(min) && Number.isFinite(max) && min >= 2 && max <= 15 && min < max) {
          nextSettings = { ...nextSettings, distanceMinAngstroms: min, distanceMaxAngstroms: max, focusSelection: 'distance_shell', siteVisible: true }
          nextSnapshot = { ...nextSnapshot, siteRadiusAngstroms: max, viewerSettings: nextSettings }
          setActiveView('workspace')
          applied += 1
        }
      }
      if (action.type === 'focus_bonds' && ['all', 'oh', 'ch', 'oh_ch'].includes(action.value)) {
        nextSettings = { ...nextSettings, bondFocus: action.value as ProteinViewerSettings['bondFocus'], focusSelection: action.value === 'all' ? nextSettings.focusSelection : 'distance_shell' }
        nextSnapshot = { ...nextSnapshot, viewerSettings: nextSettings }
        setActiveView('workspace')
        applied += 1
      }
      if (action.type === 'set_bond_style' && ['sticks', 'balls', 'hidden'].includes(action.value)) {
        nextSettings = { ...nextSettings, bondStyle: action.value as ProteinViewerSettings['bondStyle'] }
        nextSnapshot = { ...nextSnapshot, viewerSettings: nextSettings }
        applied += 1
      }
      if (action.type === 'set_ligand_style' && ['sticks', 'balls', 'cloud', 'hidden'].includes(action.value)) {
        nextSettings = { ...nextSettings, ligandStyle: action.value as ProteinViewerSettings['ligandStyle'], ligandVisible: action.value !== 'hidden' }
        nextSnapshot = { ...nextSnapshot, viewerSettings: nextSettings }
        applied += 1
      }
      if (action.type === 'set_cloud' || action.type === 'isolate_ligand') {
        const [color, opacityValue] = action.value.split(':')
        const opacity = Number(opacityValue)
        if (/^#[0-9a-f]{6}$/i.test(color) && opacity >= 0.1 && opacity <= 1) {
          nextSettings = {
            ...nextSettings,
            cloudColor: color,
            cloudOpacity: opacity,
            ligandStyle: 'cloud',
            ligandVisible: true,
            ...(action.type === 'isolate_ligand' ? { proteinVisible: false, siteVisible: false, focusSelection: 'ligand' as const } : {}),
          }
          nextSnapshot = { ...nextSnapshot, viewerSettings: nextSettings }
          setActiveView('workspace')
          applied += 1
        }
      }
      if (action.type === 'reset_scene') {
        nextSettings = { ...DEFAULT_PROTEIN_VIEWER_SETTINGS }
        nextSnapshot = { ...nextSnapshot, sceneMode: 'complex', viewerSettings: nextSettings }
        setSceneMode('complex')
        setActiveView('workspace')
        applied += 1
      }
      if (action.type === 'apply_structure_edit') {
        const operations = [...(nextSnapshot.editOperations ?? []), action.value]
        const response = await fetch('/api/structure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ basePdbId: nextSnapshot.pdbId, operations }),
        })
        const payload = (await response.json()) as StructureRevision & { before?: PdbEditStats; message?: string }
        if (!response.ok || !payload.structureUrl || !payload.coordinateSha256) {
          throw new Error(payload.message || 'The coordinate revision could not be materialized.')
        }
        nextRevision = payload
        if (action.value === 'remove_waters') nextSettings = { ...nextSettings, waterVisible: false }
        if (action.value.startsWith('remove_ligand:')) nextSettings = { ...nextSettings, ligandVisible: false }
        if (action.value.startsWith('keep_ligand:')) nextSettings = { ...nextSettings, waterVisible: false, proteinVisible: false, siteVisible: false, ligandVisible: true, focusSelection: 'ligand' }
        if (action.value.startsWith('keep_ligand_shell:')) {
          const operationParts = action.value.split(':')
          const minValue = operationParts.at(-2)
          const maxValue = operationParts.at(-1)
          const min = Number(minValue)
          const max = Number(maxValue)
          nextSettings = { ...nextSettings, waterVisible: false, proteinVisible: true, siteVisible: true, ligandVisible: true, focusSelection: 'distance_shell', distanceMinAngstroms: min, distanceMaxAngstroms: max }
          nextSnapshot = { ...nextSnapshot, siteRadiusAngstroms: max }
        }
        if (action.value.startsWith('add_water:')) nextSettings = { ...nextSettings, waterVisible: true }
        if (action.value === 'keep_binding_site') nextSettings = { ...nextSettings, waterVisible: false, proteinVisible: true, ligandVisible: true, siteVisible: true, focusSelection: 'all' }
        nextSnapshot = {
          ...nextSnapshot,
          structureUrl: payload.structureUrl,
          structureTitle: `${nextSnapshot.structureTitle.replace(/ · derived revision$/, '')} · derived revision`,
          coordinateSha256: payload.coordinateSha256,
          editOperations: payload.operations,
          atomCount: payload.after.atoms,
          waterCount: payload.after.waters,
          hydrogenCount: payload.after.hydrogens,
          viewerSettings: nextSettings,
        }
        coordinateDescriptions.push(payload.descriptions.at(-1) ?? action.value)
        if (payload.before) executionNotes.push(`Materialized coordinates: ${payload.before.atoms.toLocaleString()} → ${payload.after.atoms.toLocaleString()} atoms; ${payload.before.waters} → ${payload.after.waters} waters; SHA-256 ${payload.coordinateSha256.slice(0, 12)}…`)
        executionNotes.push(...payload.warnings)
        setActiveView('workspace')
        applied += 1
      }
      if (action.type === 'run_local_tool') {
        const [tool, first, second] = action.value.split(':')
        const parameters: Record<string, number> = {}
        if (tool === 'prepare_protein') parameters.ph = Number(first ?? 7.4)
        if (tool === 'dock') {
          parameters.exhaustiveness = Number(first ?? 8)
          parameters.poses = Number(second ?? 9)
        }
        if (tool === 'md') {
          parameters.steps = Number(first ?? 2500)
          parameters.temperature = Number(second ?? 300)
        }
        const response = await fetch('/api/compute', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            tool,
            pdbId: nextSnapshot.pdbId,
            structureUrl: nextSnapshot.structureUrl,
            operations: nextSnapshot.editOperations ?? [],
            smiles: analysis.valid ? analysis.normalized : '',
            parameters,
          }),
        })
        const payload = (await response.json()) as ComputeJobResult & { message?: string }
        if (!response.ok || !payload.summary) throw new Error(payload.message || 'The local molecular-compute job failed.')
        setLastComputeJob(payload)
        executionNotes.push(`${payload.summary} [job ${payload.jobId.slice(0, 8)} · ${payload.totalRuntimeSeconds.toFixed(1)} s]`)
        executionNotes.push(...payload.warnings)
        if (payload.primaryStructureUrl && payload.coordinateSha256 && payload.coordinateStats) {
          const coordinateOperation = `compute:${tool}:${payload.jobId}`
          nextRevision = {
            basePdbId: nextSnapshot.pdbId,
            structureUrl: payload.primaryStructureUrl,
            coordinateSha256: payload.coordinateSha256,
            operations: [coordinateOperation],
            descriptions: [payload.summary],
            warnings: payload.warnings,
            after: payload.coordinateStats,
          }
          nextSettings = {
            ...nextSettings,
            proteinVisible: tool !== 'prepare_ligand',
            ligandVisible: tool === 'prepare_ligand' || tool === 'dock',
            siteVisible: tool === 'dock',
            waterVisible: payload.coordinateStats.waters > 0,
            focusSelection: tool === 'prepare_ligand' ? 'all' : tool === 'dock' ? 'ligand' : 'all',
          }
          nextSnapshot = {
            ...nextSnapshot,
            structureUrl: payload.primaryStructureUrl,
            structureTitle: `${tool.replaceAll('_', ' ')} · local compute result`,
            coordinateSha256: payload.coordinateSha256,
            editOperations: [coordinateOperation],
            atomCount: payload.coordinateStats.atoms,
            waterCount: payload.coordinateStats.waters,
            hydrogenCount: payload.coordinateStats.hydrogens,
            viewerSettings: nextSettings,
          }
          coordinateDescriptions.push(payload.summary)
        }
        setActiveView('workspace')
        applied += 1
      }
      if (action.type === 'search_database') {
        const separator = action.value.indexOf(':')
        const source = action.value.slice(0, separator)
        const query = action.value.slice(separator + 1)
        const response = await fetch('/api/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source, query }),
        })
        const payload = (await response.json()) as { count?: number; provenance?: string; results?: Array<Record<string, unknown>>; message?: string }
        if (!response.ok) throw new Error(payload.message || 'The public database search failed.')
        const preview = (payload.results ?? []).slice(0, 5).map((result) => String(result.id ?? result.CID ?? result.chemblId ?? result.name ?? 'record')).join(', ')
        executionNotes.push(`${payload.provenance}: ${payload.count ?? 0} result${payload.count === 1 ? '' : 's'}${preview ? ` · ${preview}` : ''}.`)
        applied += 1
      }
      if (action.type === 'open_view' && ['workspace', 'structure', 'target', 'campaign', 'catalog', 'design'].includes(action.value)) {
        setActiveView(action.value as ViewId)
        applied += 1
      }
      if (action.type === 'open_view' && ['dyb-pro', 'pharmakon'].includes(action.value)) {
        window.location.assign(`/${action.value}`)
        applied += 1
      }
      if (action.type === 'commit_snapshot') {
        requestedCommitMessage = action.value
        applied += 1
      }
    }

    setViewerSettings(nextSettings)
    if (nextRevision !== structureRevision) setStructureRevision(nextRevision)
    if (coordinateDescriptions.length || requestedCommitMessage) {
      const message = requestedCommitMessage || `Coordinate edit · ${coordinateDescriptions.join(' · ')}`
      setProteinRepository((current) => commitProteinSnapshot(current, nextSnapshot, message))
    }
    if (applied) showToast(`AI applied ${applied} reversible workspace ${applied === 1 ? 'action' : 'actions'}.`)
    return executionNotes
  }, [analysis.normalized, analysis.valid, currentProteinSnapshot, showToast, structureRevision, viewerSettings])

  const sendToCopilot = async (promptOverride?: string) => {
    const prompt = (promptOverride ?? assistantInput).trim()
    if (!prompt || assistantState === 'sending') return

    const userMessage: ChatMessage = { id: makeId(), role: 'user', content: prompt }
    const nextMessages = [...messages, userMessage]
    setMessages(nextMessages)
    setAssistantInput('')
    setAssistantState('sending')

    try {
      const response = await fetch('/api/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextMessages.map(({ role, content }) => ({ role, content })),
          model: selectedModel,
          skill: selectedSkill,
          actionsEnabled: aiActionsEnabled,
          context: {
            formula: analysis.valid ? analysis.formula : undefined,
            molecularWeight: analysis.valid ? analysis.molecularWeight : undefined,
            targetName: target ? `${target.pdbId}: ${target.title ?? 'Public PDB entry'}` : undefined,
            includeSmiles,
            smiles: includeSmiles && analysis.valid ? analysis.normalized : undefined,
            pdbId: currentProteinSnapshot.pdbId,
            sceneMode: currentProteinSnapshot.sceneMode,
            activeBranch: proteinRepository.activeBranch,
            checkedOutVersionId: proteinRepository.checkedOutVersionId,
            viewerState: JSON.stringify(viewerSettings),
            coordinateState: JSON.stringify({
              sha256: currentProteinSnapshot.coordinateSha256,
              operations: currentProteinSnapshot.editOperations ?? [],
              atoms: currentProteinSnapshot.atomCount,
              waters: currentProteinSnapshot.waterCount,
              hydrogens: currentProteinSnapshot.hydrogenCount,
            }),
            selectedMolecule: molecularSelection ?? undefined,
            residueInventory,
          },
        }),
      })
      const payload = (await response.json()) as { text?: string; message?: string; code?: string; actions?: AiWorkspaceAction[]; model?: string }
      if (!response.ok || !payload.text) throw new Error(payload.message || 'The AI co-scientist could not respond.')
      const actions = aiActionsEnabled && Array.isArray(payload.actions) ? payload.actions : []
      const executionNotes = await applyAiWorkspaceActions(actions)
      const executionSummary = executionNotes.length ? `\n\nApplied result\n${executionNotes.map((note) => `• ${note}`).join('\n')}` : ''
      setMessages((current) => [...current, { id: makeId(), role: 'assistant', content: `${payload.text ?? ''}${executionSummary}`, actions, model: payload.model }])
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The AI co-scientist could not respond.'
      setMessages((current) => [
        ...current,
        {
          id: makeId(),
          role: 'assistant',
          content: `${message}\n\nLocal structure tools remain available without an OpenAI key.`,
        },
      ])
    } finally {
      setAssistantState('idle')
    }
  }

  const onAssistantKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      void sendToCopilot()
    }
  }

  const downloadCurrentCoordinates = async () => {
    try {
      const response = await fetch(currentProteinSnapshot.structureUrl)
      if (!response.ok) throw new Error('The current coordinates could not be read.')
      const url = URL.createObjectURL(await response.blob())
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = `${currentProteinSnapshot.pdbId}-${currentProteinSnapshot.editOperations?.length ? 'derived' : 'source'}.pdb`
      anchor.click()
      URL.revokeObjectURL(url)
      showToast('Downloaded the exact coordinates currently displayed.')
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Coordinate download failed.', 'error')
    }
  }

  const renderStructure = (compact = false) => (
    <section className="panel">
      <div className="panel-head">
        <PanelTitle
          icon={Dna}
          title="Experimental protein–ligand context"
          subtitle="Bundled c-Abl kinase / imatinib coordinates from PDB 1IEP; your SMILES is analyzed separately."
        />
        <span className="source-pill"><Database />PDB 1IEP</span>
      </div>
      <div className="panel-body">
        <div className="structure-protein-layout">
          <MolstarViewer
            pdbId="1IEP"
            sourceLabel="X-ray diffraction · 2.1 Å"
            structureUrl="/structures/1IEP.pdb"
            title="c-Abl kinase · imatinib (STI-571)"
          />
          <div className="molecule-summary">
            <div className="smiles-field">
              <label className="field-label" htmlFor="smiles-input">
                <span>Ligand input for local inspection</span>
                <em>kept on this device</em>
              </label>
              <input
                className="text-input"
                id="smiles-input"
                onChange={(event) => setSmiles(event.target.value)}
                placeholder="e.g. CCO"
                spellCheck={false}
                value={smiles}
              />
            </div>
            {!analysis.valid ? <div className="notice is-error"><AlertTriangle />{analysis.error ?? 'The string could not be interpreted.'}</div> : null}
            <div className="summary-formula">
              <div>
                <span>Local formula estimate</span>
                <strong>{analysis.valid ? analysis.formula : '—'}</strong>
              </div>
              <small>{analysis.valid ? `${formatDescriptor(analysis.molecularWeight)} g/mol` : 'Fix input'}</small>
            </div>
            <div className="metric-grid">
              <Metric label="Heavy atoms" value={analysis.valid ? String(analysis.heavyAtoms) : '—'} />
              <Metric label="Hetero atoms" value={analysis.valid ? String(analysis.heteroAtoms) : '—'} />
              <Metric label="cLogP est." value={analysis.valid ? formatDescriptor(analysis.logP) : '—'} />
              <Metric label="HBD / HBA" value={analysis.valid ? `${analysis.hBondDonors} / ${analysis.hBondAcceptors}` : '—'} />
              <Metric label="Rotatable" value={analysis.valid ? String(analysis.rotatableBonds) : '—'} />
              <Metric label="Ring closures" value={analysis.valid ? String(analysis.ringCount) : '—'} />
            </div>
            {analysis.valid ? (
              <div className="score-block">
                <div className="score-line"><span>Simple local range screen</span><strong>{analysis.drugLikeness}/100</strong></div>
                <div className="score-bar"><i style={{ width: `${analysis.drugLikeness}%` }} /></div>
              </div>
            ) : null}
            <button className="primary-button" disabled={localRunState === 'running'} onClick={runLocalAnalysis} type="button">
              {localRunState === 'running' ? <RefreshCw className="spin" /> : <Activity />}
              {localRunState === 'running' ? 'Refreshing…' : 'Refresh local summary'}
            </button>
          </div>
        </div>
        <div className="structure-reference-note">
          <Info />
          <span><strong>Representation boundary:</strong> the 3D scene is a real experimental reference complex. It is not a pose for the SMILES input and no docking, binding score, or molecular dynamics calculation has been run.</span>
        </div>
        {!compact ? <div className="notice is-info" style={{ marginTop: 12 }}><Info />{EXPLORATORY_NOTICE}</div> : null}
      </div>
    </section>
  )

  const renderStudio = () => (
    <section className="studio-canvas" aria-label="Molecular structural studio">
      <div className="studio-viewer-frame">
        <MolstarViewer
          height="100%"
          editOperations={currentProteinSnapshot.editOperations}
          onSceneModeChange={setSceneMode}
          onViewerSettingsChange={setViewerSettings}
          pdbId={currentProteinSnapshot.pdbId}
          sceneMode={currentProteinSnapshot.sceneMode}
          sourceLabel={currentProteinSnapshot.editOperations?.length ? `Derived PDB · ${currentProteinSnapshot.editOperations.length} coordinate edit${currentProteinSnapshot.editOperations.length === 1 ? '' : 's'}` : currentProteinSnapshot.pdbId === '1CRN' ? 'X-ray diffraction · 1.5 Å · PDB' : 'X-ray diffraction · 2.1 Å · PDB'}
          structureUrl={currentProteinSnapshot.structureUrl}
          title={currentProteinSnapshot.structureTitle}
          viewerSettings={viewerSettings}
        />
      </div>

      <div className="studio-data-strip">
        <div className="studio-record">
          <span className="studio-kicker"><Database />Active experimental record</span>
          <div><strong>{currentProteinSnapshot.pdbId}</strong><p>{currentProteinSnapshot.structureTitle}</p></div>
          <div className="studio-record-actions"><small><i />{currentProteinSnapshot.editOperations?.length ? 'Derived coordinates ready' : 'Source coordinates ready'}</small><button onClick={() => void downloadCurrentCoordinates()} title="Download the exact PDB revision currently displayed in Mol*." type="button"><Download />PDB</button></div>
        </div>
        <div className="studio-facts" aria-label="Structure facts">
          <div><span>Method</span><strong>X-ray</strong></div>
          <div><span>Resolution</span><strong>{currentProteinSnapshot.pdbId === '1CRN' ? '1.5 Å' : '2.1 Å'}</strong></div>
          <div><span>Ligand</span><strong>{currentProteinSnapshot.ligandId ? `${currentProteinSnapshot.ligandId} · ${viewerSettings.ligandStyle}` : 'None'}</strong></div>
          <div><span>Site</span><strong>{viewerSettings.focusSelection === 'distance_shell' ? `${viewerSettings.distanceMinAngstroms}–${viewerSettings.distanceMaxAngstroms} Å shell` : currentProteinSnapshot.siteRadiusAngstroms ? `${currentProteinSnapshot.siteRadiusAngstroms} Å · 28 residues` : 'Full structure'}</strong></div>
          <div><span>Atoms</span><strong>{currentProteinSnapshot.atomCount?.toLocaleString() ?? 'Not assessed'}</strong></div>
          <div><span>Waters</span><strong>{currentProteinSnapshot.waterCount ?? 'Not assessed'} · {viewerSettings.waterVisible ? 'shown' : 'hidden'}</strong></div>
          <div><span>Hydrogens</span><strong>{currentProteinSnapshot.hydrogenCount ?? 'Not assessed'}</strong></div>
          <div><span>Revision</span><strong>{currentProteinSnapshot.editOperations?.length ? `${currentProteinSnapshot.editOperations.length} real edit${currentProteinSnapshot.editOperations.length === 1 ? '' : 's'}` : 'Source PDB'}</strong></div>
        </div>
        <div className="studio-compound-context">
          <label htmlFor="studio-smiles"><span>Separate compound context</span><em>local only</em></label>
          <div>
            <input id="studio-smiles" onChange={(event) => setSmiles(event.target.value)} spellCheck={false} value={smiles} />
            <button disabled={localRunState === 'running'} onClick={runLocalAnalysis} type="button" title="Refresh local descriptor context">
              {localRunState === 'running' ? <RefreshCw className="spin" /> : <Activity />}
            </button>
          </div>
          <p>{analysis.valid ? `${analysis.formula} · ${formatDescriptor(analysis.molecularWeight)} g/mol · exploratory text analysis` : analysis.error}</p>
        </div>
      </div>
      <div className="studio-boundary"><Info /><span>{lastComputeJob ? 'The displayed result is a real local compute artifact with downloadable provenance. Engine outputs still require scientific validation.' : 'Real experimental coordinates. The SMILES field is separate context; no docking, affinity prediction, or MD has been performed.'}</span></div>
      {lastComputeJob ? (
        <section className="compute-result-strip" aria-label="Latest local compute job">
          <div className="compute-result-head">
            <span><Activity />Local compute completed</span>
            <code>{lastComputeJob.tool.replaceAll('_', ' ')} · {lastComputeJob.jobId.slice(0, 8)} · {lastComputeJob.totalRuntimeSeconds.toFixed(1)} s</code>
          </div>
          <p>{lastComputeJob.summary}</p>
          <div className="compute-artifacts">
            {lastComputeJob.artifacts.slice(0, 6).map((item) => <a href={item.url} key={`${lastComputeJob.jobId}-${item.name}`} title={`${item.kind} · SHA-256 ${item.sha256}`}><Download />{item.name}</a>)}
          </div>
          {lastComputeJob.warnings[0] ? <small><AlertTriangle />{lastComputeJob.warnings[0]}</small> : null}
        </section>
      ) : null}
    </section>
  )

  const renderTarget = () => {
    const visiblePdbId = target?.pdbId === '1CRN' ? '1CRN' : '1IEP'
    const visibleStructureUrl = visiblePdbId === '1CRN' ? '/structures/1CRN.pdb' : '/structures/1IEP.pdb'
    const visibleTitle = visiblePdbId === '1CRN' ? 'Crambin · experimental reference' : 'c-Abl kinase · imatinib (STI-571)'
    const visibleSource = visiblePdbId === '1CRN'
      ? 'Bundled experimental coordinates · X-ray · 1.5 Å'
      : 'Bundled experimental coordinates · X-ray · 2.1 Å'
    const displayTitle = target?.title ?? (visiblePdbId === '1CRN' ? 'Crambin' : 'c-Abl kinase domain in complex with STI-571')

    return (
      <section className="protein-workspace" aria-label="Protein ligand workspace">
        <aside className="structure-context">
          <p className="protein-side-kicker">Structure source</p>
          <h2 className="protein-side-title">Protein–ligand workspace</h2>
          <p className="protein-side-copy">Load a PDB identifier for metadata. The bundled coordinate viewer is immediate and works without a network connection.</p>
          <div className="smiles-field">
            <label className="field-label" htmlFor="pdb-input"><span>PDB ID</span><em>RCSB lookup</em></label>
            <div className="input-row">
              <input
                aria-label="PDB ID"
                className="text-input"
                id="pdb-input"
                maxLength={4}
                onChange={(event) => setPdbId(event.target.value.toUpperCase())}
                placeholder="e.g. 1IEP"
                spellCheck={false}
                value={pdbId}
              />
              <button aria-label="Load PDB metadata" className="primary-button" disabled={targetState === 'loading'} onClick={() => void loadTarget()} type="button">
                {targetState === 'loading' ? <RefreshCw className="spin" /> : <Search />}
              </button>
            </div>
          </div>
          {targetError ? <div className="notice is-error"><AlertTriangle />{targetError}</div> : null}
          {target?.retrievalNote ? <div className="notice is-info"><Info />{target.retrievalNote}</div> : null}
          <div className="protein-ligand-card"><span>Bundled reference ligand</span><strong>STI-571 · imatinib</strong><p>Shown as the real hetero ligand from PDB 1IEP, in warm amber sticks.</p></div>
          <p className="protein-side-footer">Raw experimental coordinates only. No protein preparation, docking, MD, RBFE, or affinity inference is performed.</p>
        </aside>

        <MolstarViewer
          pdbId={visiblePdbId}
          sourceLabel={visibleSource}
          structureUrl={visibleStructureUrl}
          title={visibleTitle}
        />

        <aside className="selection-inspector">
          <p className="protein-side-kicker">Experimental record</p>
          <h2 className="protein-side-title">{displayTitle}</h2>
          <p className="protein-side-copy">Values below are public entry metadata; the viewer itself displays bundled raw coordinates.</p>
          <ul className="protein-fact-list">
            <li><span>PDB entry</span><strong>{target?.pdbId ?? visiblePdbId}</strong></li>
            <li><span>Method</span><strong>{target?.method ?? 'X-ray diffraction'}</strong></li>
            <li><span>Resolution</span><strong>{target?.resolutionAngstroms ? `${target.resolutionAngstroms} Å` : visiblePdbId === '1CRN' ? '1.5 Å' : '2.1 Å'}</strong></li>
            <li><span>Organism</span><strong>{target?.organism ?? (visiblePdbId === '1CRN' ? 'Crambe hispanica' : 'Mus musculus')}</strong></li>
            <li><span>Coordinates</span><strong>Protein cartoon + STI sticks</strong></li>
          </ul>
          {target ? <a className="outline-button" href={target.sourceUrl} rel="noreferrer" target="_blank">Open RCSB record <ExternalLink /></a> : <button className="outline-button" onClick={() => void loadTarget()} type="button">Load 1IEP metadata <ChevronRight /></button>}
          <button className="ghost-button" onClick={() => { setActiveView('workspace'); setAssistantInput(`Help me frame careful questions about the experimental PDB ${visiblePdbId} structure.`) }} type="button"><Sparkles />Ask co-scientist</button>
        </aside>
      </section>
    )
  }

  const renderCampaign = () => (
    <section className="panel">
      <div className="panel-head">
        <PanelTitle icon={Workflow} title="Local candidate triage" subtitle="A small deterministic comparison set — not a search of commercial chemical space." />
        <button className="subtle-button" onClick={() => setSortDescending((value) => !value)} type="button"><SlidersHorizontal />{sortDescending ? 'Highest fit' : 'Lowest fit'}</button>
      </div>
      <div className="panel-body">
        <div className="summary-cards" style={{ marginBottom: 14 }}>
          <div className="summary-card"><span>Reference input</span><strong>{analysis.valid ? analysis.formula : 'Invalid'}</strong><p>Used only as the local comparison context.</p></div>
          <div className="summary-card"><span>Example set</span><strong>{candidates.length}</strong><p>Deterministic fixtures, not external search results.</p></div>
          <div className="summary-card"><span>Method</span><strong>Heuristic</strong><p>No docking, affinity, or ADMET prediction is implied.</p></div>
        </div>
        <div className="table-wrap">
          <table className="result-table">
            <thead><tr><th>Rank</th><th>Candidate</th><th>SMILES</th><th>Similarity cue</th><th>Local fit</th><th /></tr></thead>
            <tbody>
              {sortedCandidates.map((candidate, index) => (
                <tr key={`${candidate.name}-${candidate.smiles}`}>
                  <td className="rank-cell">{index + 1}</td>
                  <td><strong>{candidate.name}</strong><br /><span style={{ color: 'var(--muted-2)', fontSize: 10 }}>{candidate.note}</span></td>
                  <td className="smiles-cell" title={candidate.smiles}>{candidate.smiles}</td>
                  <td><div className="rank-score"><div className="mini-bar"><i style={{ width: `${Math.round(candidate.similarity)}%` }} /></div>{Math.round(candidate.similarity)}%</div></td>
                  <td><div className="rank-score"><div className="mini-bar"><i style={{ width: `${candidate.designScore}%` }} /></div>{candidate.designScore}</div></td>
                  <td><button className="table-link" onClick={() => { setSmiles(candidate.smiles); setActiveView('structure'); showToast(`Loaded ${candidate.name} into the structure panel.`) }} type="button">Inspect <ChevronRight /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="notice" style={{ marginTop: 14 }}><AlertTriangle /><span>Rank labels are visual triage aids derived from a local toy set. Do not use them as a substitute for validated similarity, docking, free-energy, safety, or synthesis assessment.</span></div>
      </div>
    </section>
  )

  const renderCatalog = () => (
    <section className="panel">
      <div className="panel-head"><PanelTitle icon={Grid2X2} title="Capabilities & boundaries" subtitle="Every tile states whether it works locally today or requires scientific infrastructure." /></div>
      <div className="panel-body">
        <div className="catalog-grid">
          {toolCards.map((tool) => {
            const Icon = tool.icon
            const isExternal = tool.mode === 'external'
            return (
              <article className={`tool-card ${isExternal ? 'disabled-tool' : ''}`} key={tool.name}>
                <div className="tool-card-top"><div className="tool-icon"><Icon /></div><span className={`tone-pill tone-${tool.mode}`}>{tool.mode === 'local' ? 'works locally' : tool.mode === 'ai' ? 'optional API' : 'external backend'}</span></div>
                <div><h3>{tool.name}</h3><p>{tool.description}</p></div>
                <footer>{tool.action ? <button className="table-link" onClick={() => setActiveView(tool.action ?? 'workspace')} type="button">Open <ArrowUpRight /></button> : <span className="badge"><Lock />not simulated</span>}</footer>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )

  const renderContent = () => {
    if (activeView === 'structure') return <>{renderStructure()}<section className="panel"><div className="panel-head"><PanelTitle icon={CheckCircle2} title="Interpretation cautions" subtitle="Transparent checks for the current text representation." /></div><div className="panel-body"><FlagList analysis={analysis} /></div></section></>
    if (activeView === 'target') return renderTarget()
    if (activeView === 'campaign') return renderCampaign()
    if (activeView === 'design') return <FoldsmithDesignOs />
    if (activeView === 'catalog') return renderCatalog()
    return renderStudio()
  }

  const renderLeanStructure = () => (
    <section className="b3-viewer-stage" aria-label="Structure workspace">
      <MolstarViewer
        height="100%"
        editOperations={currentProteinSnapshot.editOperations}
        onSceneModeChange={setSceneMode}
        onSelectionChange={setMolecularSelection}
        onViewerSettingsChange={setViewerSettings}
        pdbId={currentProteinSnapshot.pdbId}
        sceneMode={currentProteinSnapshot.sceneMode}
        selection={molecularSelection}
        sourceLabel={currentProteinSnapshot.editOperations?.length ? 'Derived coordinates' : 'Experimental coordinates'}
        structureUrl={currentProteinSnapshot.structureUrl}
        title={currentProteinSnapshot.structureTitle}
        viewerSettings={viewerSettings}
      />
      <div className={`b5-selection-context ${molecularSelection ? 'is-selected' : ''}`}>
        <span>{molecularSelection ? 'Selected' : 'Selection'}</span>
        <strong>{molecularSelection?.label ?? 'Click a residue or ligand'}</strong>
        {molecularSelection ? <button onClick={() => setMolecularSelection(null)} type="button">Clear</button> : null}
      </div>
      <div className="b3-structure-bar">
        <strong>{currentProteinSnapshot.pdbId}</strong>
        <span>{currentProteinSnapshot.atomCount?.toLocaleString() ?? '—'} atoms</span>
        <span>{currentProteinSnapshot.waterCount ?? '—'} waters</span>
        <span>{currentProteinSnapshot.ligandId ?? 'no ligand'}</span>
        <span>{viewerSettings.focusSelection === 'distance_shell' ? `${viewerSettings.distanceMinAngstroms}–${viewerSettings.distanceMaxAngstroms} Å` : currentProteinSnapshot.sceneMode}</span>
        <div className="b3-scene-switch">
          {(['complex', 'pocket', 'surface'] as ProteinSceneMode[]).filter((mode) => currentProteinSnapshot.pdbId !== '1CRN' || mode !== 'pocket').map((mode) => <button className={sceneMode === mode ? 'is-active' : ''} key={mode} onClick={() => setSceneMode(mode)} type="button">{mode === 'pocket' ? 'Site' : mode}</button>)}
        </div>
        <button className="b3-pdb-button" onClick={() => void downloadCurrentCoordinates()} type="button">PDB</button>
      </div>
      {lastComputeJob ? <div className="b3-job"><span>{lastComputeJob.tool.replaceAll('_', ' ')}</span><strong>{lastComputeJob.summary}</strong><code>{lastComputeJob.totalRuntimeSeconds.toFixed(1)} s</code></div> : null}
    </section>
  )

  const renderLeanCompound = () => (
    <section className="b3-data-page">
      <div className="b3-data-head">
        <input aria-label="SMILES" onChange={(event) => setSmiles(event.target.value)} spellCheck={false} value={smiles} />
        <button disabled={localRunState === 'running'} onClick={runLocalAnalysis} type="button">Analyze</button>
      </div>
      <div className="b3-compound-grid">
        <div className="b3-sketch"><MoleculeSketch analysis={analysis} /></div>
        <dl className="b3-metrics">
          <div><dt>Formula</dt><dd>{analysis.valid ? analysis.formula : '—'}</dd></div>
          <div><dt>Mass</dt><dd>{analysis.valid ? `${formatDescriptor(analysis.molecularWeight)} g/mol` : '—'}</dd></div>
          <div><dt>Heavy</dt><dd>{analysis.valid ? analysis.heavyAtoms : '—'}</dd></div>
          <div><dt>HBD / HBA</dt><dd>{analysis.valid ? `${analysis.hBondDonors} / ${analysis.hBondAcceptors}` : '—'}</dd></div>
          <div><dt>cLogP</dt><dd>{analysis.valid ? formatDescriptor(analysis.logP) : '—'}</dd></div>
          <div><dt>Local score</dt><dd>{analysis.valid ? analysis.drugLikeness : '—'}</dd></div>
        </dl>
      </div>
      {!analysis.valid ? <p className="b3-error">{analysis.error}</p> : null}
    </section>
  )

  const renderLeanTarget = () => {
    const visiblePdbId = target?.pdbId === '1CRN' ? '1CRN' : '1IEP'
    return (
      <section className="b3-target-page">
        <div className="b3-target-query">
          <input aria-label="PDB ID" maxLength={4} onChange={(event) => setPdbId(event.target.value.toUpperCase())} value={pdbId} />
          <button disabled={targetState === 'loading'} onClick={() => void loadTarget()} type="button">Load</button>
        </div>
        <MolstarViewer
          height="100%"
          pdbId={visiblePdbId}
          sourceLabel={target?.method ?? 'X-ray diffraction'}
          structureUrl={visiblePdbId === '1CRN' ? '/structures/1CRN.pdb' : '/structures/1IEP.pdb'}
          title={target?.title ?? (visiblePdbId === '1CRN' ? 'Crambin' : 'c-Abl kinase · imatinib')}
        />
        <div className="b3-target-meta">
          <strong>{target?.pdbId ?? visiblePdbId}</strong>
          <span>{target?.resolutionAngstroms ? `${target.resolutionAngstroms} Å` : visiblePdbId === '1CRN' ? '1.5 Å' : '2.1 Å'}</span>
          <span>{target?.organism ?? (visiblePdbId === '1CRN' ? 'Crambe hispanica' : 'Mus musculus')}</span>
          {target?.sourceUrl ? <a href={target.sourceUrl} rel="noreferrer" target="_blank">RCSB</a> : null}
        </div>
        {targetError ? <p className="b3-error">{targetError}</p> : null}
      </section>
    )
  }

  const renderLeanCampaign = () => (
    <section className="b3-table-page">
      <div className="b3-table-head"><strong>{analysis.valid ? analysis.formula : 'Candidates'}</strong><button onClick={() => setSortDescending((value) => !value)} type="button">{sortDescending ? 'High first' : 'Low first'}</button></div>
      <div className="b3-candidate-list">
        {sortedCandidates.map((candidate, index) => (
          <button key={`${candidate.name}-${candidate.smiles}`} onClick={() => { setSmiles(candidate.smiles); setActiveView('structure') }} title={candidate.note} type="button">
            <b>{String(index + 1).padStart(2, '0')}</b><span><strong>{candidate.name}</strong><code>{candidate.smiles}</code></span><em>{candidate.designScore}</em><small>{Math.round(candidate.similarity)}%</small>
          </button>
        ))}
      </div>
    </section>
  )

  const renderLeanCatalog = () => (
    <section className="b3-tool-grid" aria-label="Available tools">
      {toolCards.map((tool) => <button key={tool.name} onClick={() => setActiveView(tool.action ?? 'workspace')} title={tool.description} type="button"><strong>{tool.name}</strong><span>{tool.mode}</span></button>)}
    </section>
  )

  const renderLeanContent = () => {
    if (activeView === 'structure') return renderLeanCompound()
    if (activeView === 'target') return renderLeanTarget()
    if (activeView === 'campaign') return renderLeanCampaign()
    if (activeView === 'design') return <FoldsmithDesignOs />
    if (activeView === 'catalog') return renderLeanCatalog()
    return renderLeanStructure()
  }

  return (
    <div className={`b3-shell ${activeView === 'design' ? 'is-design' : ''}`}>
      <header className="b3-header">
        <button className="b3-wordmark" onClick={() => setActiveView('workspace')} title="Structure workspace" type="button">F</button>
        <nav aria-label="Workspace">
          {([
            ['workspace', 'Structure'],
            ['design', 'Design'],
            ['structure', 'Compound'],
            ['target', 'Target'],
            ['campaign', 'Rank'],
            ['catalog', 'Tools'],
          ] as Array<[ViewId, string]>).map(([id, label]) => <button className={activeView === id ? 'is-active' : ''} key={id} onClick={() => setActiveView(id)} type="button">{label}</button>)}
          <button onClick={() => window.location.assign('/dyb-pro')} type="button">DYB</button>
          <button onClick={() => window.location.assign('/pharmakon')} type="button">Pharma</button>
        </nav>
        <div className="b3-head-actions">
          <button onClick={() => setHistoryOpen(true)} title="Protein version history" type="button">{proteinRepository.activeBranch}@{shortVersionId(proteinRepository.checkedOutVersionId)}</button>
          <button onClick={saveWorkspace} title="Save locally" type="button">Save</button>
          <button onClick={exportReport} title="Export report" type="button">Export</button>
          <button onClick={resetWorkspace} title="New workspace" type="button">New</button>
        </div>
      </header>

      <main className="b3-main">
        <div className="b3-content">{renderLeanContent()}</div>
        {activeView !== 'design' ? <aside className="b3-chat" aria-label="AI workspace agent">
          <details className="b4-agent-settings">
            <summary><strong>{AI_MODELS.find((model) => model.id === selectedModel)?.label ?? selectedModel}</strong><span>{AI_SKILLS.find((skill) => skill.id === selectedSkill)?.label ?? selectedSkill}</span><em>{aiActionsEnabled ? 'Actions on' : 'Advisory'}</em></summary>
            <div className="b3-chat-config">
              <label><span>Model</span><select aria-label="OpenAI model" onChange={(event) => setSelectedModel(event.target.value as AiModelId)} title="OpenAI model" value={selectedModel}>{AI_MODELS.map((model) => <option key={model.id} value={model.id}>{model.label}</option>)}</select></label>
              <label><span>Skill</span><select aria-label="AI skill" onChange={(event) => setSelectedSkill(event.target.value as AiSkillId)} title="Agent skill" value={selectedSkill}>{AI_SKILLS.map((skill) => <option key={skill.id} value={skill.id}>{skill.label}</option>)}</select></label>
              <label className="b4-action-toggle" title="Allow the agent to apply reversible scene and coordinate changes"><input checked={aiActionsEnabled} onChange={(event) => setAiActionsEnabled(event.target.checked)} type="checkbox" />Apply changes</label>
            </div>
          </details>
          {molecularSelection ? <div className="b5-chat-context"><span>Context</span><strong>{molecularSelection.label}</strong></div> : null}
          <div className="b3-chat-log" aria-live="polite">
            {messages.map((message) => <div className={`b3-message ${message.role}`} key={message.id}><span>{message.role === 'assistant' ? 'Agent' : 'You'}{message.model ? ` · ${message.model}` : ''}</span><p>{message.content}</p>{message.actions?.length ? <div>{message.actions.map((action, index) => <small key={`${action.type}-${action.value}-${index}`} title={action.reason}>{formatAiAction(action)}</small>)}</div> : null}</div>)}
            {assistantState === 'sending' ? <div className="b3-thinking"><i /><i /><i /></div> : null}
          </div>
          <div className="b3-composer">
            <label title="Share the exact compound SMILES with the model"><input checked={includeSmiles} onChange={(event) => setIncludeSmiles(event.target.checked)} type="checkbox" />SMILES</label>
            <textarea aria-label="Ask the agent" onChange={(event) => setAssistantInput(event.target.value)} onKeyDown={onAssistantKeyDown} placeholder="Ask or change anything" rows={1} value={assistantInput} />
            <button aria-label="Send" disabled={!assistantInput.trim() || assistantState === 'sending'} onClick={() => void sendToCopilot()} type="button">Send</button>
          </div>
        </aside> : null}
      </main>
      <ProteinHistoryDrawer
        currentSnapshot={currentProteinSnapshot}
        onCheckout={checkoutProteinState}
        onClose={() => setHistoryOpen(false)}
        onCommit={commitProteinState}
        onCreateBranch={createBranchFromVersion}
        onExport={exportProteinHistory}
        onRevert={revertProteinState}
        onSwitchBranch={switchBranch}
        onTag={tagProteinState}
        open={historyOpen}
        repository={proteinRepository}
      />
      {toast ? <div className={`b3-toast ${toast.tone === 'error' ? 'is-error' : ''}`} role="status">{toast.message}</div> : null}
    </div>
  )
}

function FlagList({ analysis }: { analysis: MoleculeAnalysis }) {
  if (!analysis.valid) {
    return <div className="notice is-error"><AlertTriangle />{analysis.error ?? 'No local descriptors are available until the SMILES string is valid.'}</div>
  }

  return (
    <ul className="flag-list">
      {analysis.flags.map((flag, index) => <li className={flag.tone === 'caution' ? 'is-caution' : ''} key={`${flag.message}-${index}`}>{flag.tone === 'caution' ? <AlertTriangle /> : <CheckCircle2 />}{flag.message}</li>)}
    </ul>
  )
}

function MetadataRow({ label, value, link }: { label: string; value: string; link?: string }) {
  return <div className="metadata-row"><span>{label}</span>{link ? <a href={link} rel="noreferrer" target="_blank">{value} <ExternalLink style={{ display: 'inline', width: 11, height: 11, verticalAlign: 'middle' }} /></a> : <strong>{value}</strong>}</div>
}
