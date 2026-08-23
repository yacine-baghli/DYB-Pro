export type ProteinSceneMode = 'complex' | 'pocket' | 'surface'

export type ProteinViewerSettings = {
  waterVisible: boolean
  proteinVisible: boolean
  ligandVisible: boolean
  siteVisible: boolean
  focusSelection: 'all' | 'site' | 'ligand' | 'waters' | 'oxygen' | 'carbon' | 'oxygen_carbon' | 'distance_shell'
  proteinRepresentation: 'cartoon' | 'surface' | 'sticks'
  distanceMinAngstroms: number
  distanceMaxAngstroms: number
  bondFocus: 'all' | 'oh' | 'ch' | 'oh_ch'
  bondStyle: 'sticks' | 'balls' | 'hidden'
  ligandStyle: 'sticks' | 'balls' | 'cloud' | 'hidden'
  cloudColor: string
  cloudOpacity: number
}

export const DEFAULT_PROTEIN_VIEWER_SETTINGS: ProteinViewerSettings = {
  waterVisible: false,
  proteinVisible: true,
  ligandVisible: true,
  siteVisible: true,
  focusSelection: 'all',
  proteinRepresentation: 'cartoon',
  distanceMinAngstroms: 2,
  distanceMaxAngstroms: 5,
  bondFocus: 'all',
  bondStyle: 'sticks',
  ligandStyle: 'sticks',
  cloudColor: '#58d6ff',
  cloudOpacity: 0.55,
}

export type ProteinSnapshot = {
  pdbId: string
  structureUrl: string
  structureTitle: string
  coordinateSha256: string
  chainId: string | null
  ligandId: string | null
  sceneMode: ProteinSceneMode
  siteRadiusAngstroms: number | null
  smilesContext: string
  viewerSettings?: ProteinViewerSettings
  editOperations?: string[]
  atomCount?: number
  waterCount?: number
  hydrogenCount?: number
}

export type ProteinVersion = {
  id: string
  parentId: string | null
  branch: string
  message: string
  author: string
  createdAt: string
  tags: string[]
  snapshot: ProteinSnapshot
}

export type ProteinRepository = {
  schemaVersion: 1
  name: string
  activeBranch: string
  checkedOutVersionId: string
  branches: Record<string, string>
  versions: ProteinVersion[]
}

export type ProteinSnapshotDiff = {
  field: string
  before: string
  after: string
}

export const PROTEIN_REPOSITORY_STORAGE_KEY = 'moleculepilot:protein-repository:v1'

export const BUNDLED_COORDINATE_HASHES: Record<string, string> = {
  '1IEP': '577386b4b8bc58a570facba0c8a843386842caef5ed7b60106c685d0f68d4218',
  '1CRN': '42199a30a0701864a2a5cc76cd7f35cc544cd0e65fbcf63e03c166543249b811',
}

const initialSmiles = 'CC(=O)Oc1ccccc1C(=O)O'

const importedSnapshot: ProteinSnapshot = {
  pdbId: '1IEP',
  structureUrl: '/structures/1IEP.pdb',
  structureTitle: 'c-Abl kinase domain in complex with STI-571',
  coordinateSha256: BUNDLED_COORDINATE_HASHES['1IEP'],
  chainId: null,
  ligandId: null,
  sceneMode: 'complex',
  siteRadiusAngstroms: null,
  smilesContext: initialSmiles,
  viewerSettings: { ...DEFAULT_PROTEIN_VIEWER_SETTINGS },
  editOperations: [],
  atomCount: 4710,
  waterCount: 172,
  hydrogenCount: 0,
}

const chainSnapshot: ProteinSnapshot = {
  ...importedSnapshot,
  chainId: 'A',
  ligandId: 'STI 201',
}

const curatedSnapshot: ProteinSnapshot = {
  ...chainSnapshot,
  sceneMode: 'pocket',
  siteRadiusAngstroms: 5,
}

export function createDefaultProteinRepository(): ProteinRepository {
  const versions: ProteinVersion[] = [
    {
      id: '61a9e18c',
      parentId: null,
      branch: 'main',
      message: 'Import experimental PDB 1IEP coordinates',
      author: 'MoleculePilot',
      createdAt: '2026-08-22T17:42:00.000Z',
      tags: ['source/1iep'],
      snapshot: importedSnapshot,
    },
    {
      id: 'b42e77d1',
      parentId: '61a9e18c',
      branch: 'main',
      message: 'Isolate chain A and bound imatinib',
      author: 'MoleculePilot',
      createdAt: '2026-08-22T18:05:00.000Z',
      tags: [],
      snapshot: chainSnapshot,
    },
    {
      id: 'e8c3f2a7',
      parentId: 'b42e77d1',
      branch: 'main',
      message: 'Curate reproducible 5 Å binding-site scene',
      author: 'MoleculePilot',
      createdAt: '2026-08-22T18:24:00.000Z',
      tags: ['v1.0-curated'],
      snapshot: curatedSnapshot,
    },
  ]

  return {
    schemaVersion: 1,
    name: 'abl1-imatinib-studio',
    activeBranch: 'main',
    checkedOutVersionId: 'e8c3f2a7',
    branches: { main: 'e8c3f2a7' },
    versions,
  }
}

export function isProteinRepository(value: unknown): value is ProteinRepository {
  if (!value || typeof value !== 'object') return false
  const repository = value as Partial<ProteinRepository>
  return repository.schemaVersion === 1
    && typeof repository.name === 'string'
    && typeof repository.activeBranch === 'string'
    && typeof repository.checkedOutVersionId === 'string'
    && !!repository.branches
    && typeof repository.branches === 'object'
    && Array.isArray(repository.versions)
    && repository.versions.every((version) => (
      !!version
      && typeof version.id === 'string'
      && typeof version.message === 'string'
      && typeof version.createdAt === 'string'
      && !!version.snapshot
      && typeof version.snapshot.pdbId === 'string'
      && typeof version.snapshot.sceneMode === 'string'
    ))
}

export function getProteinVersion(repository: ProteinRepository, versionId: string) {
  return repository.versions.find((version) => version.id === versionId) ?? null
}

export function getBranchHead(repository: ProteinRepository, branch = repository.activeBranch) {
  const versionId = repository.branches[branch]
  return versionId ? getProteinVersion(repository, versionId) : null
}

function makeVersionId() {
  const random = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().replaceAll('-', '')
    : `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`
  return random.slice(0, 8)
}

export function commitProteinSnapshot(
  repository: ProteinRepository,
  snapshot: ProteinSnapshot,
  message: string,
): ProteinRepository {
  const headId = repository.branches[repository.activeBranch] ?? repository.checkedOutVersionId
  const version: ProteinVersion = {
    id: makeVersionId(),
    parentId: headId || null,
    branch: repository.activeBranch,
    message: message.trim() || 'Update protein workspace',
    author: 'Local researcher',
    createdAt: new Date().toISOString(),
    tags: [],
    snapshot: { ...snapshot },
  }

  return {
    ...repository,
    checkedOutVersionId: version.id,
    branches: { ...repository.branches, [repository.activeBranch]: version.id },
    versions: [...repository.versions, version],
  }
}

export function checkoutProteinVersion(repository: ProteinRepository, versionId: string): ProteinRepository {
  if (!getProteinVersion(repository, versionId)) return repository
  return { ...repository, checkedOutVersionId: versionId }
}

export function revertToProteinVersion(repository: ProteinRepository, versionId: string): ProteinRepository {
  const target = getProteinVersion(repository, versionId)
  if (!target) return repository
  return commitProteinSnapshot(repository, target.snapshot, `Revert workspace to ${shortVersionId(target.id)} · ${target.message}`)
}

export function createProteinBranch(repository: ProteinRepository, rawName: string, fromVersionId: string): ProteinRepository {
  const name = normalizeBranchName(rawName)
  if (!name || repository.branches[name] || !getProteinVersion(repository, fromVersionId)) return repository
  return {
    ...repository,
    activeBranch: name,
    checkedOutVersionId: fromVersionId,
    branches: { ...repository.branches, [name]: fromVersionId },
  }
}

export function switchProteinBranch(repository: ProteinRepository, branch: string): ProteinRepository {
  const headId = repository.branches[branch]
  if (!headId) return repository
  return { ...repository, activeBranch: branch, checkedOutVersionId: headId }
}

export function tagProteinVersion(repository: ProteinRepository, versionId: string, rawTag: string): ProteinRepository {
  const tag = normalizeTag(rawTag)
  if (!tag) return repository
  return {
    ...repository,
    versions: repository.versions.map((version) => (
      version.id === versionId && !version.tags.includes(tag)
        ? { ...version, tags: [...version.tags, tag] }
        : version
    )),
  }
}

export function diffProteinSnapshots(before: ProteinSnapshot, after: ProteinSnapshot): ProteinSnapshotDiff[] {
  const fields: Array<[keyof ProteinSnapshot, string, (value: ProteinSnapshot[keyof ProteinSnapshot]) => string]> = [
    ['pdbId', 'PDB entry', String],
    ['coordinateSha256', 'Coordinate SHA-256', (value) => String(value).slice(0, 12)],
    ['chainId', 'Chain selection', (value) => value ? String(value) : 'All chains'],
    ['ligandId', 'Ligand selection', (value) => value ? String(value) : 'None'],
    ['sceneMode', 'Scene', String],
    ['siteRadiusAngstroms', 'Site radius', (value) => value === null ? 'None' : `${value} Å`],
    ['smilesContext', 'Compound context', String],
    ['viewerSettings', 'Viewer edits', (value) => value ? JSON.stringify(value) : 'Default scene'],
    ['editOperations', 'Coordinate edits', (value) => Array.isArray(value) && value.length ? value.join(', ') : 'None'],
  ]

  return fields.flatMap(([key, field, format]) => {
    if (before[key] === after[key]) return []
    return [{ field, before: format(before[key]), after: format(after[key]) }]
  })
}

export function shortVersionId(versionId: string) {
  return versionId.slice(0, 7)
}

export function normalizeBranchName(value: string) {
  return value.trim().toLowerCase().replace(/[^a-z0-9/_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36)
}

export function normalizeTag(value: string) {
  return value.trim().replace(/[^a-zA-Z0-9._/-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 36)
}
