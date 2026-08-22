export const LOCAL_COMPUTE_TOOLS = [
  {
    id: 'prepare_protein',
    label: 'Protein preparation',
    engine: 'PDBFixer + OpenMM',
    description: 'Replace standard noncanonical residues, add missing heavy atoms and explicit hydrogens, choose pH, and optionally retain water.',
  },
  {
    id: 'prepare_ligand',
    label: 'Ligand preparation',
    engine: 'RDKit ETKDGv3',
    description: 'Build an explicit-hydrogen 3D conformer and locally optimize it with MMFF94 or UFF.',
  },
  {
    id: 'dock',
    label: 'Molecular docking',
    engine: 'Meeko + AutoDock Vina',
    description: 'Prepare PDBQT inputs, build a ligand-centered search box, dock reproducibly, and export scored poses.',
  },
  {
    id: 'md',
    label: 'Molecular dynamics',
    engine: 'OpenMM + MDAnalysis',
    description: 'Prepare a protein-only implicit-solvent system, minimize, run Langevin dynamics, and report RMSD and radius of gyration.',
  },
] as const

export type LocalComputeToolId = (typeof LOCAL_COMPUTE_TOOLS)[number]['id']

export type ComputeArtifact = {
  name: string
  kind: string
  bytes: number
  sha256: string
  url: string
}

export type ComputeJobResult = {
  jobId: string
  tool: LocalComputeToolId
  summary: string
  metrics: Record<string, unknown>
  artifacts: ComputeArtifact[]
  warnings: string[]
  engineVersions: Record<string, string>
  totalRuntimeSeconds: number
  primaryPdb?: string
  primaryStructureUrl?: string
  coordinateSha256?: string
  coordinateStats?: {
    atoms: number
    proteinAtoms: number
    heteroAtoms: number
    waters: number
    hydrogens: number
    chains: string[]
    ligandResidues: string[]
  }
}

export function isLocalComputeToolId(value: unknown): value is LocalComputeToolId {
  return typeof value === 'string' && LOCAL_COMPUTE_TOOLS.some((tool) => tool.id === value)
}
