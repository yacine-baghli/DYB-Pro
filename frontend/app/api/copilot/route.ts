import OpenAI from 'openai'
import {
  DEFAULT_AI_MODEL,
  DEFAULT_AI_SKILL,
  isAiModelId,
  isAiSkillId,
  type AiWorkspaceAction,
} from '@/lib/ai-config'
import { normalizePdbEditOperation } from '@/lib/pdb-editing'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type IncomingMessage = {
  role: 'user' | 'assistant'
  content: string
}

type CopilotPayload = {
  messages?: IncomingMessage[]
  model?: string
  skill?: string
  actionsEnabled?: boolean
  context?: {
    formula?: string
    molecularWeight?: number
    smiles?: string
    targetName?: string
    includeSmiles?: boolean
    pdbId?: string
    sceneMode?: string
    activeBranch?: string
    checkedOutVersionId?: string
    viewerState?: string
    coordinateState?: string
    selectedMolecule?: {
      kind?: string
      label?: string
      chain?: string
      residueName?: string
      residueNumber?: number
      atomName?: string
      element?: string
      serial?: number
    }
    residueInventory?: string
  }
}

const MAX_MESSAGE_COUNT = 8
const MAX_MESSAGE_LENGTH = 4_000

const RESIDUE_ALIASES: Array<[RegExp, string]> = [
  [/\b(?:alanine|ala)\b/i, 'ALA'], [/\b(?:arginine|arg)\b/i, 'ARG'], [/\b(?:asparagine|asn)\b/i, 'ASN'],
  [/\b(?:aspartate|aspartic acid|asp)\b/i, 'ASP'], [/\b(?:cysteine|cys)\b/i, 'CYS'], [/\b(?:glutamine|gln)\b/i, 'GLN'],
  [/\b(?:glutamate|glutamic acid|glu)\b/i, 'GLU'], [/\b(?:glycine|gly)\b/i, 'GLY'], [/\b(?:histidine|his)\b/i, 'HIS'],
  [/\b(?:isoleucine|ile)\b/i, 'ILE'], [/\b(?:leucine|leu)\b/i, 'LEU'], [/\b(?:lysine|lys)\b/i, 'LYS'],
  [/\b(?:methionine|met)\b/i, 'MET'], [/\b(?:phenylalanine|phe)\b/i, 'PHE'], [/\b(?:proline|pro)\b/i, 'PRO'],
  [/\b(?:serine|ser)\b/i, 'SER'], [/\b(?:threonine|thr)\b/i, 'THR'], [/\b(?:tryptophan|trp)\b/i, 'TRP'],
  [/\b(?:tyrosine|tyrosene|tyr)\b/i, 'TYR'], [/\b(?:valine|val)\b/i, 'VAL'],
]

type SelectedMoleculeContext = {
  kind: string
  label: string
  chain: string
  residueName: string
  residueNumber: number | null
  atomName: string
  element: string
  serial: number | null
}

const baseInstructions = `You are MoleculePilot, an AI research-support assistant inside a local molecular workbench.

Your role is to explain user-selected local molecular summaries, help draft transparent experimental next steps, and clarify computational-chemistry concepts. Be concise, evidence-aware, and honest about uncertainty.

Hard rules:
- Do not invent docking scores, binding affinities, pKa values, ADMET results, molecular dynamics outcomes, literature citations, or external database results.
- The local app's descriptors and 2D sketch are exploratory heuristics, not validated predictions.
- Do not describe visualization or a heuristic rank as docking, protein preparation, MD, RBFE, or clinical evidence.
- Do not give medical, diagnostic, dosing, or patient-specific advice.
- Encourage review by a qualified scientist before decisions or synthesis.
- If context includes a SMILES string, it was deliberately opted in by the user. Otherwise, do not ask for it unless needed.
- Never claim that changing a visualization changes experimental coordinates or creates a scientifically validated structure.
- Workspace actions are constrained, local, and reversible. Scene actions change only the view. apply_structure_edit materializes a real derived PDB revision, hashes it, and preserves the original in history.
- A molecular item described as selected was explicitly clicked by the researcher in Mol*. Treat “this”, “that”, “it”, and “the selected one” as that exact item unless the new request clearly names another item.
- The residue inventory comes from the currently loaded coordinate file. Use it to answer inventory questions and resolve an exact residue identifier instead of claiming you cannot inspect the structure.
- The workbench has real local RDKit, PDBFixer, OpenMM, MDAnalysis, Meeko, AutoDock Vina, ProLIF, Open Babel, Gemmi, and Biopython engines. You may request only the explicitly supported bounded jobs below; never claim a job finished until the workspace returns its execution result.
- When the researcher explicitly requests a supported workspace or compute operation and actions are enabled, you must include the matching action. Never write “running”, “proceeding”, or “I’ll do it” with an empty actions array.
- A docking score is not a measured affinity. A short MD trajectory is not equilibration, convergence, binding stability, efficacy, safety, or clinical evidence.

Keep the answer concise. Use plain text suitable for an in-app research chat.`

const skillInstructions = {
  research: 'Research explainer skill: explain the selected evidence. Return no workspace actions.',
  scene: 'Structure director skill: when the user clearly requests it, you may change the scene or materialize supported derived-coordinate edits. Coordinate edits are automatically versioned.',
  site: 'Binding-site analyst skill: prioritize ligand-centered distance shells, explicit-water decisions, interaction-focused representations, and precise coordinate provenance.',
  editing: 'Coordinate engineer skill: execute explicit atom, residue, chain, ligand, and rigid-body edits when selectors and numeric parameters are unambiguous. Warn that direct geometry edits require minimization and validation.',
  compute: 'Compute operator skill: translate the request into bounded protein preparation, ligand preparation, AutoDock Vina, or OpenMM jobs and report engine provenance without overstating results.',
  data: 'Database scout skill: use official RCSB, PubChem, and ChEMBL searches, clearly separate retrieved records from inference, and retain provenance.',
  design: 'Protein design strategist skill: connect structural evidence to versioned design work, candidate ranking, and the integrated Foldsmith Design view.',
  versioning: 'Version curator skill: when requested, you may change a scene, materialize supported derived-coordinate edits, and append non-destructive protein snapshots.',
  workflow: 'Workflow agent skill: combine explanation, scene editing, supported coordinate editing, workspace navigation, and non-destructive versioning when they directly fulfill the request.',
} as const

const responseSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    text: { type: 'string', minLength: 1, maxLength: 6000 },
    actions: {
      type: 'array',
      maxItems: 6,
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          type: { type: 'string', enum: ['set_scene', 'set_visibility', 'focus_selection', 'set_representation', 'set_distance_shell', 'focus_bonds', 'set_bond_style', 'set_ligand_style', 'set_cloud', 'isolate_ligand', 'reset_scene', 'apply_structure_edit', 'run_local_tool', 'search_database', 'open_view', 'commit_snapshot'] },
          value: { type: 'string', maxLength: 160 },
          reason: { type: 'string', maxLength: 240 },
        },
        required: ['type', 'value', 'reason'],
      },
    },
  },
  required: ['text', 'actions'],
} as const

function toText(value: unknown, maxLength: number) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function sanitizeMessages(messages: unknown): IncomingMessage[] {
  if (!Array.isArray(messages)) return []

  return messages
    .slice(-MAX_MESSAGE_COUNT)
    .flatMap((message): IncomingMessage[] => {
      if (!message || typeof message !== 'object') return []
      const candidate = message as Record<string, unknown>
      const role = candidate.role === 'assistant' ? 'assistant' : candidate.role === 'user' ? 'user' : null
      const content = toText(candidate.content, MAX_MESSAGE_LENGTH)
      return role && content ? [{ role, content }] : []
    })
}

function inventoryResidues(summary: string, residueName: string) {
  const group = summary.split('|').map((value) => value.trim()).find((value) => value.startsWith(`${residueName} `))
  if (!group) return []
  return group.slice(residueName.length + 1).split(',').map((value) => value.trim()).filter((value) => /^[A-Za-z0-9_]:-?\d{1,4}$/.test(value))
}

function referencedResidueName(messages: IncomingMessage[]) {
  for (const message of [...messages].reverse()) {
    if (message.role !== 'user') continue
    const match = RESIDUE_ALIASES.find(([pattern]) => pattern.test(message.content))
    if (match) return match[1]
  }
  return ''
}

function resolveResidueRequest(messages: IncomingMessage[], selected: SelectedMoleculeContext, inventory: string) {
  const users = messages.filter((message) => message.role === 'user')
  const last = users.at(-1)?.content.trim() ?? ''
  const lower = last.toLowerCase()
  const selectedResidueId = selected.chain && selected.residueNumber !== null ? `${selected.chain}:${selected.residueNumber}` : ''
  const asksToRemove = /\b(remove|delete)\b/.test(lower)
  const refersToSelection = /\b(this|that|it|selected|clicked)\b/.test(lower)
  if (asksToRemove && selectedResidueId && (refersToSelection || !RESIDUE_ALIASES.some(([pattern]) => pattern.test(last)))) {
    return {
      action: { type: 'apply_structure_edit', value: `remove_residue:${selectedResidueId}`, reason: `Remove the explicitly selected ${selected.residueName} ${selectedResidueId} in a versioned derived coordinate revision.` } as AiWorkspaceAction,
      text: `Using the selected ${selected.residueName} ${selectedResidueId}. I requested its removal as a versioned derived coordinate revision; the original remains in history.`,
    }
  }

  const residueName = referencedResidueName(messages)
  const candidates = residueName ? inventoryResidues(inventory, residueName) : []
  const asksForList = /\b(list|show|which|what)\b/.test(lower) && /\b(existing|available|ones|residues?)\b/.test(lower)
  if (asksForList && residueName) {
    return { listing: candidates.length ? `${residueName} residues in the current coordinates: ${candidates.join(', ')}.` : `No ${residueName} residues are present in the current coordinates.` }
  }

  const priorRemoveRequest = users.slice(0, -1).reverse().find((message) => /\b(remove|delete)\b/i.test(message.content))
  const authorizedChoice = asksToRemove && /\b(one|any|random)\b/.test(lower)
    || /^(?:choose\s+)?(?:one|any|random)(?:\s+one)?[.!\s]*$/i.test(last) && !!priorRemoveRequest
  if (authorizedChoice && residueName && candidates.length) {
    const seed = users.map((message) => message.content).join('|').split('').reduce((sum, character) => sum + character.charCodeAt(0), 0)
    const residueId = candidates[seed % candidates.length]
    return {
      action: { type: 'apply_structure_edit', value: `remove_residue:${residueId}`, reason: `The researcher authorized choosing one ${residueName} from the current residue inventory.` } as AiWorkspaceAction,
      text: `I selected ${residueName} ${residueId} from the current coordinate inventory and requested its removal as a versioned derived revision. The source coordinates remain recoverable in history.`,
    }
  }
  return {}
}

function sanitizeActions(value: unknown, enabled: boolean, skill: keyof typeof skillInstructions): AiWorkspaceAction[] {
  if (!enabled || skill === 'research' || !Array.isArray(value)) return []
  return value.slice(0, 6).flatMap((candidate): AiWorkspaceAction[] => {
    if (!candidate || typeof candidate !== 'object') return []
    const action = candidate as Record<string, unknown>
    const type = action.type
    const rawValue = toText(action.value, 160)
    const normalizedValue = rawValue.toLowerCase()
    const reason = toText(action.reason, 240)
    if (type === 'set_scene' && ['complex', 'pocket', 'surface'].includes(normalizedValue)) return [{ type, value: normalizedValue, reason }]
    if (type === 'set_visibility' && ['waters:on', 'waters:off', 'protein:on', 'protein:off', 'ligand:on', 'ligand:off', 'site:on', 'site:off'].includes(normalizedValue)) return [{ type, value: normalizedValue, reason }]
    if (type === 'focus_selection' && ['all', 'site', 'ligand', 'waters', 'oxygen', 'carbon', 'oxygen_carbon'].includes(normalizedValue)) return [{ type, value: normalizedValue, reason }]
    if (type === 'set_representation' && ['cartoon', 'surface', 'sticks'].includes(normalizedValue)) return [{ type, value: normalizedValue, reason }]
    if (type === 'set_distance_shell') {
      const [min, max] = normalizedValue.split(':').map(Number)
      if (Number.isFinite(min) && Number.isFinite(max) && min >= 2 && max <= 15 && min < max) return [{ type, value: `${min}:${max}`, reason }]
    }
    if (type === 'focus_bonds' && ['all', 'oh', 'ch', 'oh_ch'].includes(normalizedValue)) return [{ type, value: normalizedValue, reason }]
    if (type === 'set_bond_style' && ['sticks', 'balls', 'hidden'].includes(normalizedValue)) return [{ type, value: normalizedValue, reason }]
    if (type === 'set_ligand_style' && ['sticks', 'balls', 'cloud', 'hidden'].includes(normalizedValue)) return [{ type, value: normalizedValue, reason }]
    if (type === 'set_cloud' || type === 'isolate_ligand') {
      const match = normalizedValue.match(/^(#[0-9a-f]{6}):(0(?:\.\d+)?|1(?:\.0+)?)$/)
      if (match) {
        const opacity = Number(match[2])
        if (opacity >= 0.1 && opacity <= 1) return [{ type, value: `${match[1]}:${opacity}`, reason }]
      }
    }
    if (type === 'reset_scene') return [{ type, value: 'default', reason }]
    if (type === 'apply_structure_edit') {
      const operation = normalizePdbEditOperation(rawValue)
      return operation ? [{ type, value: operation, reason }] : []
    }
    if (type === 'run_local_tool') {
      if (normalizedValue === 'prepare_ligand') return [{ type, value: normalizedValue, reason }]
      const proteinMatch = normalizedValue.match(/^prepare_protein:(\d+(?:\.\d+)?)$/)
      if (proteinMatch && Number(proteinMatch[1]) >= 0 && Number(proteinMatch[1]) <= 14) return [{ type, value: `prepare_protein:${Number(proteinMatch[1])}`, reason }]
      const dockMatch = normalizedValue.match(/^dock:(\d{1,2}):(\d{1,2})$/)
      if (dockMatch && Number(dockMatch[1]) >= 1 && Number(dockMatch[1]) <= 32 && Number(dockMatch[2]) >= 1 && Number(dockMatch[2]) <= 20) return [{ type, value: `dock:${Number(dockMatch[1])}:${Number(dockMatch[2])}`, reason }]
      const mdMatch = normalizedValue.match(/^md:(\d{3,6}):(\d{3})$/)
      if (mdMatch && Number(mdMatch[1]) >= 100 && Number(mdMatch[1]) <= 100000 && Number(mdMatch[2]) >= 250 && Number(mdMatch[2]) <= 400) return [{ type, value: `md:${Number(mdMatch[1])}:${Number(mdMatch[2])}`, reason }]
    }
    if (type === 'search_database') {
      const match = rawValue.match(/^(rcsb|pubchem|chembl):(.{2,120})$/i)
      if (match) return [{ type, value: `${match[1].toLowerCase()}:${match[2].trim()}`, reason }]
    }
    if (type === 'open_view' && ['workspace', 'structure', 'target', 'campaign', 'catalog', 'design', 'dyb-pro', 'pharmakon'].includes(normalizedValue)) return [{ type, value: normalizedValue, reason }]
    if (type === 'commit_snapshot' && rawValue) return [{ type, value: rawValue, reason }]
    return []
  })
}

function inferExplicitComputeAction(message: string): AiWorkspaceAction[] {
  const text = message.trim()
  const lower = text.toLowerCase()
  if (/^(dock|run docking|perform docking|start docking)\b/.test(lower) || /\b(run|perform|start|execute)\b.{0,40}\bdock(?:ing)?\b/.test(lower)) {
    const exhaustiveness = Number(lower.match(/exhaustiveness\s*(?:=|of|:)??\s*(\d{1,2})/)?.[1] ?? 8)
    const poses = Number(lower.match(/(\d{1,2})\s+poses?/)?.[1] ?? 9)
    return [{ type: 'run_local_tool', value: `dock:${Math.min(32, Math.max(1, exhaustiveness))}:${Math.min(20, Math.max(1, poses))}`, reason: 'The researcher explicitly requested a bounded local AutoDock Vina run.' }]
  }
  if (/^(run|perform|start|execute)\b.{0,50}\b(md|molecular dynamics)\b/.test(lower)) {
    const steps = Number(lower.match(/([\d,]{3,8})\s+steps?/)?.[1]?.replaceAll(',', '') ?? 2500)
    const temperature = Number(lower.match(/(\d{3})\s*(?:k|kelvin)\b/)?.[1] ?? 300)
    return [{ type: 'run_local_tool', value: `md:${Math.min(100000, Math.max(100, steps))}:${Math.min(400, Math.max(250, temperature))}`, reason: 'The researcher explicitly requested a bounded local OpenMM run.' }]
  }
  if (/^(prepare|fix|protonate)\b.{0,50}\bprotein\b/.test(lower) || /^protein preparation\b/.test(lower)) {
    const ph = Number(lower.match(/ph\s*(\d{1,2}(?:\.\d+)?)/)?.[1] ?? 7.4)
    return [{ type: 'run_local_tool', value: `prepare_protein:${Math.min(14, Math.max(0, ph))}`, reason: 'The researcher explicitly requested local protein preparation.' }]
  }
  if (/^(prepare|build|generate)\b.{0,40}\b(ligand|conformer)\b/.test(lower)) {
    return [{ type: 'run_local_tool', value: 'prepare_ligand', reason: 'The researcher explicitly requested local ligand preparation.' }]
  }
  const search = lower.match(/\bsearch\s+(rcsb|pubchem|chembl)(?:\s+(?:for|about))?\s+(.{2,120})$/)
  if (search) return [{ type: 'search_database', value: `${search[1]}:${search[2].replace(/[?.!]+$/, '').trim()}`, reason: `The researcher explicitly requested an official ${search[1].toUpperCase()} search.` }]
  return []
}

export async function POST(request: Request) {
  const apiKey = process.env.OPENAI_API_KEY?.trim()
  if (!apiKey) {
    return Response.json(
      {
        code: 'OPENAI_NOT_CONFIGURED',
        message:
          'AI Co-Scientist is optional. Add OPENAI_API_KEY to .env.local and restart the local server.',
      },
      { status: 503 },
    )
  }

  let payload: CopilotPayload
  try {
    payload = (await request.json()) as CopilotPayload
  } catch {
    return Response.json({ message: 'Send a valid JSON request.' }, { status: 400 })
  }

  const messages = sanitizeMessages(payload.messages)
  const lastUserMessage = [...messages].reverse().find((message) => message.role === 'user')
  if (!lastUserMessage) {
    return Response.json({ message: 'Include one user message.' }, { status: 400 })
  }

  const rawContext = payload.context && typeof payload.context === 'object' ? payload.context : {}
  const model = isAiModelId(payload.model) ? payload.model : (isAiModelId(process.env.OPENAI_MODEL?.trim()) ? process.env.OPENAI_MODEL.trim() : DEFAULT_AI_MODEL)
  const skill = isAiSkillId(payload.skill) ? payload.skill : DEFAULT_AI_SKILL
  const actionsEnabled = payload.actionsEnabled === true
  const context = {
    formula: toText(rawContext.formula, 120),
    molecularWeight:
      typeof rawContext.molecularWeight === 'number' && Number.isFinite(rawContext.molecularWeight)
        ? rawContext.molecularWeight.toFixed(2)
        : '',
    targetName: toText(rawContext.targetName, 200),
    smiles: rawContext.includeSmiles ? toText(rawContext.smiles, 2_000) : '',
    pdbId: toText(rawContext.pdbId, 12),
    sceneMode: toText(rawContext.sceneMode, 20),
    activeBranch: toText(rawContext.activeBranch, 80),
    checkedOutVersionId: toText(rawContext.checkedOutVersionId, 40),
    viewerState: toText(rawContext.viewerState, 500),
    coordinateState: toText(rawContext.coordinateState, 1_000),
    selectedMolecule: (() => {
      const raw = rawContext.selectedMolecule && typeof rawContext.selectedMolecule === 'object' ? rawContext.selectedMolecule : {}
      return {
        kind: toText(raw.kind, 20),
        label: toText(raw.label, 160),
        chain: toText(raw.chain, 4),
        residueName: toText(raw.residueName, 8).toUpperCase(),
        residueNumber: typeof raw.residueNumber === 'number' && Number.isFinite(raw.residueNumber) ? raw.residueNumber : null,
        atomName: toText(raw.atomName, 12),
        element: toText(raw.element, 4).toUpperCase(),
        serial: typeof raw.serial === 'number' && Number.isFinite(raw.serial) ? raw.serial : null,
      } satisfies SelectedMoleculeContext
    })(),
    residueInventory: toText(rawContext.residueInventory, 6_000),
  }

  const contextLines = [
    context.formula ? `Formula: ${context.formula}` : '',
    context.molecularWeight ? `Approximate molecular weight: ${context.molecularWeight} g/mol` : '',
    context.targetName ? `Target / structure context: ${context.targetName}` : '',
    context.smiles ? `User-approved SMILES context: ${context.smiles}` : '',
    context.pdbId ? `Visible PDB entry: ${context.pdbId}` : '',
    context.sceneMode ? `Current Mol* scene: ${context.sceneMode}` : '',
    context.activeBranch ? `Protein history branch: ${context.activeBranch}` : '',
    context.checkedOutVersionId ? `Checked-out snapshot: ${context.checkedOutVersionId}` : '',
    context.viewerState ? `Current viewer edits: ${context.viewerState}` : '',
    context.coordinateState ? `Current coordinate revision: ${context.coordinateState}` : '',
    context.selectedMolecule.label ? `Explicit Mol* selection: ${JSON.stringify(context.selectedMolecule)}` : '',
    context.residueInventory ? `Current residue inventory (residue name followed by exact chain:number IDs): ${context.residueInventory}` : '',
  ].filter(Boolean)

  const conversation = messages
    .map((message) => `${message.role === 'assistant' ? 'Assistant' : 'Researcher'}: ${message.content}`)
    .join('\n\n')

  try {
    const client = new OpenAI({ apiKey })
    const response = await client.responses.create({
      model,
      store: false,
      instructions: `${baseInstructions}\n\n${skillInstructions[skill]}\n\n${actionsEnabled ? `Safe workspace actions are enabled. Use actions when the researcher explicitly requests a supported change.
Supported action values:
- set_scene: complex, pocket, or surface.
- set_visibility: waters:on/off, protein:on/off, ligand:on/off, or site:on/off.
- focus_selection: all, site, ligand, waters, oxygen, carbon, or oxygen_carbon.
- set_representation: cartoon, surface, or sticks.
- set_distance_shell: min:max, where min is at least 2 Å, max is at most 15 Å, and min is smaller than max. This isolates protein residues whose nearest heavy atom lies in that distance shell from STI-571.
- focus_bonds: all, oh, ch, or oh_ch. OH/CH requires explicit H atoms in the current coordinate revision.
- set_bond_style: sticks, balls, or hidden.
- set_ligand_style: sticks, balls, cloud, or hidden.
- set_cloud: #rrggbb:opacity, with opacity from 0.1 to 1.
- isolate_ligand: #rrggbb:opacity. This hides protein/site, focuses the ligand, and renders a Gaussian molecular cloud in that color.
- reset_scene: default.
- apply_structure_edit: remove_waters; remove_ligand:STI; keep_ligand:STI:A:201; keep_ligand_shell:STI:A:201:min:max; remove_chain:A; keep_chain:A; remove_residue:A:201; keep_binding_site; translate_ligand:STI:dx:dy:dz; rotate_ligand:STI:axisX:axisY:axisZ:angleDegrees; transform_ligand:STI:axisX:axisY:axisZ:angle:dx:dy:dz; transform_chain:A:axisX:axisY:axisZ:angle:dx:dy:dz; transform_residue:A:201:axisX:axisY:axisZ:angle:dx:dy:dz; transform_all:axisX:axisY:axisZ:angle:dx:dy:dz; delete_atom:serial; move_atom:serial:dx:dy:dz; set_atom_position:serial:x:y:z; add_atom:parentSerial:element:x:y:z; rename_chain:A:B; add_water:x:y:z; or add_hydrogen:parentSerial:x:y:z. Rigid transforms rotate around the selected centroid, then translate. Coordinate edits are automatically committed, so do not add commit_snapshot merely to save them.
- run_local_tool: prepare_protein:pH; prepare_ligand; dock:exhaustiveness:poses; or md:steps:temperatureK. These execute installed open-source engines locally and may take time. Defaults when unspecified: preparation pH 7.4, docking 8:9, MD 2500:300. Ligand preparation and docking use the current local SMILES field inside the browser even when raw SMILES was not opted into AI context; you do not need to see the string to issue the action.
- search_database: rcsb:query, pubchem:query, or chembl:query. These query the official public APIs and return explicit provenance; no API key is required.
- open_view: workspace, structure, target, campaign, catalog, design, dyb-pro, or pharmakon.
- commit_snapshot: a concise commit message.
Use exact lowercase values. You can return up to six actions in execution order. “Hide/show” means a reversible scene action; “remove/delete/keep only in the file” means apply_structure_edit, which creates a real derived coordinate revision. When the user asks about existing residues, answer from the supplied inventory. When they say “this/that/it” and there is an explicit Mol* selection, use its exact chain, residue number, and atom serial. If they authorize “one”, “any”, or “random”, choose a concrete matching residue from the inventory and execute the removal instead of asking them to provide an ID. For a requested 2–15 Å ligand environment, use set_distance_shell:2:15. If they explicitly want a derived coordinate file containing only the selected ligand plus that shell, use apply_structure_edit keep_ligand_shell:STI:A:201:2:15. For OH/CH bond isolation at a distance, combine set_distance_shell with focus_bonds. For “ligand only, no protein, colored cloud”, use isolate_ligand when they mean the view; when they explicitly say remove the surrounding protein from the coordinate file, use apply_structure_edit keep_ligand:STI:A:201 and then set_cloud. “Remove sticks” means set_bond_style:hidden for environment bonds and set_ligand_style:balls/cloud/hidden for the ligand. If the user requests docking, preparation, MD, or official database search, use the matching real tool action instead of saying it is unavailable. Explain necessary scientific choices and limitations, but do not block a bounded local run. Never apply a geometric transform, atom move/add/delete, or absolute coordinate change unless the user supplies an unambiguous selection and every required numeric parameter. Direct transforms change coordinates but do not minimize energy, repair bonds, or validate chemistry; say so briefly. Never add water, hydrogen, or another atom through the primitive editor unless the user supplies exact coordinates; prefer prepare_protein for validated PDBFixer hydrogen addition. If OH/CH is requested with zero hydrogens, offer/run prepare_protein first when appropriate.` : 'Workspace actions are disabled. The actions array must be empty.'}`,
      input: `${contextLines.length ? `Selected local context (exploratory):\n${contextLines.join('\n')}\n\n` : ''}${conversation}`,
      text: {
        format: {
          type: 'json_schema',
          name: 'moleculepilot_response',
          strict: true,
          schema: responseSchema,
        },
        verbosity: 'low',
      },
      max_output_tokens: 1_400,
    })

    const rawOutput = response.output_text?.trim()
    if (!rawOutput) {
      return Response.json({ message: 'The AI service returned no text. Please try again.' }, { status: 502 })
    }
    const parsed = JSON.parse(rawOutput) as { text?: unknown; actions?: unknown }
    let text = toText(parsed.text, 6_000)
    if (!text) return Response.json({ message: 'The AI service returned an invalid response. Please try again.' }, { status: 502 })
    let actions = sanitizeActions(parsed.actions, actionsEnabled, skill)
    if (!actions.length && actionsEnabled && skill !== 'research') actions = inferExplicitComputeAction(lastUserMessage.content)
    const residueResolution = resolveResidueRequest(messages, context.selectedMolecule, context.residueInventory)
    if (residueResolution.listing) text = `${text}\n\n${residueResolution.listing}`
    if (residueResolution.action && actionsEnabled && skill !== 'research' && !actions.some((action) => action.type === 'apply_structure_edit')) {
      actions = [...actions, residueResolution.action].slice(0, 6)
      text = residueResolution.text ?? text
    }

    return Response.json({ text, actions, model, skill })
  } catch (error) {
    const status = typeof error === 'object' && error && 'status' in error ? (error as { status?: number }).status : undefined
    if (status === 401 || status === 403) {
      return Response.json(
        { code: 'OPENAI_AUTH_FAILED', message: 'The configured OpenAI key was not accepted. Check .env.local and restart the server.' },
        { status: 503 },
      )
    }

    return Response.json(
      { code: 'OPENAI_UNAVAILABLE', message: 'The AI service is temporarily unavailable. Local analysis remains available.' },
      { status: 502 },
    )
  }
}
