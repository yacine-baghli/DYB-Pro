export type MolecularSelection = {
  kind: 'atom' | 'residue' | 'ligand' | 'water'
  label: string
  chain: string
  residueName: string
  residueNumber: number
  atomName: string
  element: string
  serial: number
}

export type PdbResidueInventoryItem = {
  record: 'ATOM' | 'HETATM'
  chain: string
  residueName: string
  residueNumber: number
  atomCount: number
}

const WATER_NAMES = new Set(['HOH', 'WAT', 'DOD'])

export function parsePdbResidueInventory(pdb: string): PdbResidueInventoryItem[] {
  const residues = new Map<string, PdbResidueInventoryItem>()
  for (const line of pdb.split(/\r?\n/)) {
    const record = line.slice(0, 6).trim()
    if (record !== 'ATOM' && record !== 'HETATM') continue
    const residueName = line.slice(17, 20).trim().toUpperCase()
    if (WATER_NAMES.has(residueName)) continue
    const chain = line.slice(21, 22).trim() || '_'
    const residueNumber = Number.parseInt(line.slice(22, 26), 10)
    if (!residueName || !Number.isFinite(residueNumber)) continue
    const key = `${record}:${chain}:${residueName}:${residueNumber}`
    const existing = residues.get(key)
    if (existing) existing.atomCount += 1
    else residues.set(key, { record, chain, residueName, residueNumber, atomCount: 1 })
  }
  return [...residues.values()].sort((left, right) => (
    left.residueName.localeCompare(right.residueName)
    || left.chain.localeCompare(right.chain)
    || left.residueNumber - right.residueNumber
  ))
}

export function summarizePdbResidueInventory(items: PdbResidueInventoryItem[]) {
  const groups = new Map<string, string[]>()
  for (const item of items) {
    const entries = groups.get(item.residueName) ?? []
    entries.push(`${item.chain}:${item.residueNumber}`)
    groups.set(item.residueName, entries)
  }
  return [...groups.entries()].map(([residueName, ids]) => `${residueName} ${ids.join(',')}`).join(' | ')
}

