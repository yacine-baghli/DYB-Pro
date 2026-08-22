export const AI_MODELS = [
  { id: 'gpt-5.6-terra', label: 'GPT-5.6 Terra', detail: 'Best balanced' },
  { id: 'gpt-5.6-sol', label: 'GPT-5.6 Sol', detail: 'Highest capability' },
  { id: 'gpt-5.6-luna', label: 'GPT-5.6 Luna', detail: 'Fast frontier' },
  { id: 'gpt-5.4', label: 'GPT-5.4', detail: 'Deep analysis' },
  { id: 'gpt-5.4-mini', label: 'GPT-5.4 mini', detail: 'Efficient default' },
  { id: 'gpt-5.4-nano', label: 'GPT-5.4 nano', detail: 'Lowest cost' },
  { id: 'gpt-5.2', label: 'GPT-5.2', detail: 'Compatible reasoning' },
  { id: 'gpt-5-mini', label: 'GPT-5 mini', detail: 'Fast reasoning' },
  { id: 'gpt-4.1', label: 'GPT-4.1', detail: 'Non-reasoning' },
  { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini', detail: 'Legacy economy' },
] as const

export type AiModelId = (typeof AI_MODELS)[number]['id']
export const DEFAULT_AI_MODEL: AiModelId = 'gpt-5.6-terra'

export const AI_SKILLS = [
  { id: 'research', label: 'Research explainer', detail: 'Interprets selected evidence without changing the workspace.' },
  { id: 'scene', label: 'Structure director', detail: 'Controls Mol* and materializes supported derived PDB edits.' },
  { id: 'site', label: 'Binding-site analyst', detail: 'Builds distance shells, ligand environments, and interaction-focused scenes.' },
  { id: 'editing', label: 'Coordinate engineer', detail: 'Applies explicit atom, residue, chain, and rigid-body coordinate transformations.' },
  { id: 'compute', label: 'Compute operator', detail: 'Plans and runs local preparation, docking, and bounded MD jobs.' },
  { id: 'data', label: 'Database scout', detail: 'Queries official structural and chemical databases with provenance.' },
  { id: 'design', label: 'Protein design strategist', detail: 'Moves between structural evidence, version control, and Foldsmith design cycles.' },
  { id: 'versioning', label: 'Version curator', detail: 'Creates, compares, and preserves coordinate revisions.' },
  { id: 'workflow', label: 'Workflow agent', detail: 'Combines scene, coordinate, navigation, and version tools iteratively.' },
] as const

export type AiSkillId = (typeof AI_SKILLS)[number]['id']
export const DEFAULT_AI_SKILL: AiSkillId = 'workflow'

export type AiWorkspaceAction = {
  type: 'set_scene' | 'set_visibility' | 'focus_selection' | 'set_representation' | 'set_distance_shell' | 'focus_bonds' | 'set_bond_style' | 'set_ligand_style' | 'set_cloud' | 'isolate_ligand' | 'reset_scene' | 'apply_structure_edit' | 'run_local_tool' | 'search_database' | 'open_view' | 'commit_snapshot'
  value: string
  reason: string
}

export function isAiModelId(value: unknown): value is AiModelId {
  return typeof value === 'string' && AI_MODELS.some((model) => model.id === value)
}

export function isAiSkillId(value: unknown): value is AiSkillId {
  return typeof value === 'string' && AI_SKILLS.some((skill) => skill.id === value)
}
