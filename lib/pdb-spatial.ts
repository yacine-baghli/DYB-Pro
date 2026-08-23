export type PdbAtomPoint = {
  serial: number
  atomName: string
  residueName: string
  chain: string
  residueNumber: number
  element: string
  x: number
  y: number
  z: number
  record: 'ATOM' | 'HETATM'
}

export type PdbSpatialAnalysis = {
  residueSelectors: Array<{ auth_asym_id: string; auth_seq_id: number }>
  ligandAtomIds: number[]
  ohAtomIds: number[]
  chAtomIds: number[]
  residueCount: number
  minAngstroms: number
  maxAngstroms: number
}

function parsePoint(line: string): PdbAtomPoint | null {
  const record = line.slice(0, 6).trim()
  if (record !== 'ATOM' && record !== 'HETATM') return null
  const values = {
    serial: Number.parseInt(line.slice(6, 11), 10),
    residueNumber: Number.parseInt(line.slice(22, 26), 10),
    x: Number.parseFloat(line.slice(30, 38)),
    y: Number.parseFloat(line.slice(38, 46)),
    z: Number.parseFloat(line.slice(46, 54)),
  }
  if (!Object.values(values).every(Number.isFinite)) return null
  return {
    record,
    ...values,
    atomName: line.slice(12, 16).trim(),
    residueName: line.slice(17, 20).trim().toUpperCase(),
    chain: line.slice(21, 22).trim() || '_',
    element: (line.slice(76, 78).trim() || line.slice(12, 14).trim().replace(/[^A-Za-z]/g, '')).toUpperCase(),
  }
}

function squaredDistance(left: PdbAtomPoint, right: PdbAtomPoint) {
  const dx = left.x - right.x
  const dy = left.y - right.y
  const dz = left.z - right.z
  return dx * dx + dy * dy + dz * dz
}

export function analyzePdbSpatial(
  pdb: string,
  minAngstroms: number,
  maxAngstroms: number,
  ligand = { residueName: 'STI', chain: 'A', residueNumber: 201 },
): PdbSpatialAnalysis {
  const atoms = pdb.split(/\r?\n/).map(parsePoint).filter((atom): atom is PdbAtomPoint => !!atom)
  const ligandAtoms = atoms.filter((atom) => atom.residueName === ligand.residueName && atom.chain === ligand.chain && atom.residueNumber === ligand.residueNumber)
  const minSquared = minAngstroms ** 2
  const maxSquared = maxAngstroms ** 2
  const residues = new Map<string, PdbAtomPoint[]>()

  for (const atom of atoms) {
    if (atom.record !== 'ATOM') continue
    const key = `${atom.chain}:${atom.residueNumber}`
    const group = residues.get(key) ?? []
    group.push(atom)
    residues.set(key, group)
  }

  const selectedResidueAtoms: PdbAtomPoint[] = []
  const residueSelectors: PdbSpatialAnalysis['residueSelectors'] = []
  for (const [key, residueAtoms] of residues) {
    const nearestSquared = Math.min(...residueAtoms.flatMap((atom) => ligandAtoms.map((ligandAtom) => squaredDistance(atom, ligandAtom))))
    if (!Number.isFinite(nearestSquared) || nearestSquared < minSquared || nearestSquared > maxSquared) continue
    const [chain, residueNumber] = key.split(':')
    residueSelectors.push({ auth_asym_id: chain, auth_seq_id: Number(residueNumber) })
    selectedResidueAtoms.push(...residueAtoms)
  }

  const bondCandidates = [...selectedResidueAtoms, ...ligandAtoms]
  const hydrogens = bondCandidates.filter((atom) => atom.element === 'H')
  const ohAtomIds = new Set<number>()
  const chAtomIds = new Set<number>()
  for (const hydrogen of hydrogens) {
    const bonded = bondCandidates
      .filter((atom) => atom.element === 'O' || atom.element === 'C')
      .map((atom) => ({ atom, distanceSquared: squaredDistance(atom, hydrogen) }))
      .filter(({ distanceSquared }) => distanceSquared >= 0.36 && distanceSquared <= 1.69)
      .sort((left, right) => left.distanceSquared - right.distanceSquared)[0]?.atom
    if (!bonded) continue
    const target = bonded.element === 'O' ? ohAtomIds : chAtomIds
    target.add(bonded.serial)
    target.add(hydrogen.serial)
  }

  return {
    residueSelectors,
    ligandAtomIds: ligandAtoms.map((atom) => atom.serial),
    ohAtomIds: [...ohAtomIds],
    chAtomIds: [...chAtomIds],
    residueCount: residueSelectors.length,
    minAngstroms,
    maxAngstroms,
  }
}

