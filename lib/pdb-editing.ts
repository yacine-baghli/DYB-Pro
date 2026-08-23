export type PdbEditStats = {
  atoms: number
  proteinAtoms: number
  heteroAtoms: number
  waters: number
  hydrogens: number
  chains: string[]
  ligandResidues: string[]
}

export type PdbEditResult = {
  pdb: string
  operations: string[]
  before: PdbEditStats
  after: PdbEditStats
  descriptions: string[]
  warnings: string[]
}

const SITE_RESIDUES_1IEP = new Set([248, 253, 256, 269, 270, 271, 286, 289, 290, 293, 299, 313, 314, 315, 316, 317, 318, 321, 322, 359, 360, 361, 362, 370, 379, 380, 381, 382])
const WATER_NAMES = new Set(['HOH', 'WAT', 'DOD'])

type AtomRecord = {
  record: 'ATOM' | 'HETATM'
  serial: number
  atomName: string
  residueName: string
  chain: string
  residueNumber: number
  x: number
  y: number
  z: number
  element: string
}

function parseAtom(line: string): AtomRecord | null {
  const record = line.slice(0, 6).trim()
  if (record !== 'ATOM' && record !== 'HETATM') return null
  const serial = Number.parseInt(line.slice(6, 11), 10)
  const residueNumber = Number.parseInt(line.slice(22, 26), 10)
  const x = Number.parseFloat(line.slice(30, 38))
  const y = Number.parseFloat(line.slice(38, 46))
  const z = Number.parseFloat(line.slice(46, 54))
  if (![serial, residueNumber, x, y, z].every(Number.isFinite)) return null
  return {
    record,
    serial,
    atomName: line.slice(12, 16).trim(),
    residueName: line.slice(17, 20).trim().toUpperCase(),
    chain: line.slice(21, 22).trim() || '_',
    residueNumber,
    x,
    y,
    z,
    element: (line.slice(76, 78).trim() || line.slice(12, 14).trim().replace(/[^A-Za-z]/g, '')).toUpperCase(),
  }
}

function isWater(atom: AtomRecord) {
  return WATER_NAMES.has(atom.residueName)
}

function finiteCoordinate(value: string) {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) && Math.abs(parsed) <= 9999 ? parsed : null
}

function finiteDistance(value: string) {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) && parsed >= 2 && parsed <= 15 ? parsed : null
}

export function normalizePdbEditOperation(rawValue: unknown): string | null {
  if (typeof rawValue !== 'string') return null
  const value = rawValue.trim().replaceAll(' ', '')
  const lower = value.toLowerCase()
  if (lower === 'remove_waters' || lower === 'keep_binding_site') return lower

  const parts = value.split(':')
  const command = parts[0]?.toLowerCase()
  if (command === 'remove_ligand' && /^[A-Za-z0-9]{1,3}$/.test(parts[1] ?? '')) return `remove_ligand:${parts[1].toUpperCase()}`
  if (command === 'keep_ligand' && /^[A-Za-z0-9]{1,3}$/.test(parts[1] ?? '')) {
    if (parts.length === 2) return `keep_ligand:${parts[1].toUpperCase()}`
    if (parts.length === 4 && /^[A-Za-z0-9_]$/.test(parts[2] ?? '') && /^-?\d{1,4}$/.test(parts[3] ?? '')) {
      return `keep_ligand:${parts[1].toUpperCase()}:${parts[2].toUpperCase()}:${Number.parseInt(parts[3], 10)}`
    }
  }
  if (command === 'keep_ligand_shell' && /^[A-Za-z0-9]{1,3}$/.test(parts[1] ?? '') && (parts.length === 4 || parts.length === 6)) {
    const hasResidueSelector = parts.length === 6
    if (hasResidueSelector && (!/^[A-Za-z0-9_]$/.test(parts[2] ?? '') || !/^-?\d{1,4}$/.test(parts[3] ?? ''))) return null
    const min = finiteDistance(parts[hasResidueSelector ? 4 : 2])
    const max = finiteDistance(parts[hasResidueSelector ? 5 : 3])
    if (min !== null && max !== null && min < max) {
      const selector = hasResidueSelector ? `:${parts[2].toUpperCase()}:${Number.parseInt(parts[3], 10)}` : ''
      return `keep_ligand_shell:${parts[1].toUpperCase()}${selector}:${min}:${max}`
    }
  }
  if ((command === 'remove_chain' || command === 'keep_chain') && /^[A-Za-z0-9_]$/.test(parts[1] ?? '')) return `${command}:${parts[1].toUpperCase()}`
  if (command === 'remove_residue' && /^[A-Za-z0-9_]$/.test(parts[1] ?? '') && /^-?\d{1,4}$/.test(parts[2] ?? '')) {
    return `remove_residue:${parts[1].toUpperCase()}:${Number.parseInt(parts[2], 10)}`
  }
  if (command === 'translate_ligand' && /^[A-Za-z0-9]{1,3}$/.test(parts[1] ?? '') && parts.length === 5) {
    const coordinates = parts.slice(2).map(finiteCoordinate)
    if (coordinates.every((coordinate) => coordinate !== null && Math.abs(coordinate) <= 25)) {
      return `translate_ligand:${parts[1].toUpperCase()}:${coordinates.join(':')}`
    }
  }
  if (command === 'add_water' && parts.length === 4) {
    const coordinates = parts.slice(1).map(finiteCoordinate)
    if (coordinates.every((coordinate) => coordinate !== null)) return `add_water:${coordinates.join(':')}`
  }
  if (command === 'add_hydrogen' && /^\d{1,5}$/.test(parts[1] ?? '') && parts.length === 5) {
    const coordinates = parts.slice(2).map(finiteCoordinate)
    if (coordinates.every((coordinate) => coordinate !== null)) return `add_hydrogen:${Number.parseInt(parts[1], 10)}:${coordinates.join(':')}`
  }
  return null
}

export function describePdbEditOperation(operation: string) {
  const [command, ...parts] = operation.split(':')
  if (command === 'remove_waters') return 'Remove all deposited water records'
  if (command === 'keep_binding_site') return 'Keep only the 1IEP 5 Å site and bound STI-571'
  if (command === 'remove_ligand') return `Remove ligand residue ${parts[0]}`
  if (command === 'keep_ligand') return `Keep only ligand ${parts.length === 3 ? `${parts[0]} ${parts[1]}:${parts[2]}` : parts[0]}`
  if (command === 'keep_ligand_shell') return `Keep ${parts.length === 5 ? `${parts[0]} ${parts[1]}:${parts[2]}` : parts[0]} and protein residues in its ${parts.at(-2)}–${parts.at(-1)} Å shell`
  if (command === 'remove_chain') return `Remove chain ${parts[0]}`
  if (command === 'keep_chain') return `Keep only chain ${parts[0]}`
  if (command === 'remove_residue') return `Remove residue ${parts[0]}:${parts[1]}`
  if (command === 'translate_ligand') return `Translate ${parts[0]} by (${parts.slice(1).join(', ')}) Å`
  if (command === 'add_water') return `Add water oxygen at (${parts.join(', ')}) Å`
  if (command === 'add_hydrogen') return `Add explicit hydrogen bonded to atom serial ${parts[0]}`
  return operation
}

export function getPdbStats(pdb: string): PdbEditStats {
  const atoms = pdb.split(/\r?\n/).map(parseAtom).filter((atom): atom is AtomRecord => !!atom)
  const proteinAtoms = atoms.filter((atom) => atom.record === 'ATOM').length
  const waters = atoms.filter(isWater).length
  const chains = [...new Set(atoms.map((atom) => atom.chain))].sort()
  const ligandResidues = [...new Set(atoms
    .filter((atom) => atom.record === 'HETATM' && !isWater(atom))
    .map((atom) => `${atom.residueName} ${atom.chain}:${atom.residueNumber}`))].sort()
  return {
    atoms: atoms.length,
    proteinAtoms,
    heteroAtoms: atoms.length - proteinAtoms,
    waters,
    hydrogens: atoms.filter((atom) => atom.element === 'H').length,
    chains,
    ligandResidues,
  }
}

function replaceCoordinate(line: string, offset: [number, number, number]) {
  const atom = parseAtom(line)
  if (!atom) return line
  const coordinates = [atom.x + offset[0], atom.y + offset[1], atom.z + offset[2]]
    .map((coordinate) => coordinate.toFixed(3).padStart(8))
  return `${line.slice(0, 30)}${coordinates.join('')}${line.slice(54)}`
}

function makeAtomLine({
  record,
  serial,
  atomName,
  residueName,
  chain,
  residueNumber,
  x,
  y,
  z,
  element,
}: AtomRecord) {
  return `${record.padEnd(6)}${String(serial).padStart(5)} ${atomName.padEnd(4).slice(0, 4)} ${residueName.padStart(3).slice(-3)} ${chain.slice(0, 1)}${String(residueNumber).padStart(4)}    ${x.toFixed(3).padStart(8)}${y.toFixed(3).padStart(8)}${z.toFixed(3).padStart(8)}${'1.00'.padStart(6)}${'20.00'.padStart(6)}          ${element.padStart(2).slice(-2)}  `
}

function cleanConect(lines: string[], removedSerials: Set<number>) {
  return lines.flatMap((line) => {
    if (!line.startsWith('CONECT')) return [line]
    const serials = line.slice(6).match(/\d{1,5}/g)?.map(Number) ?? []
    const [source, ...targets] = serials
    if (!source || removedSerials.has(source)) return []
    const kept = targets.filter((serial) => !removedSerials.has(serial))
    return kept.length ? [`CONECT${String(source).padStart(5)}${kept.map((serial) => String(serial).padStart(5)).join('')}`] : []
  })
}

export function applyPdbEdits(sourcePdb: string, rawOperations: unknown[], basePdbId: string): PdbEditResult {
  const operations = rawOperations.slice(0, 12).map(normalizePdbEditOperation).filter((operation): operation is string => !!operation)
  const before = getPdbStats(sourcePdb)
  let lines = sourcePdb.replace(/\r\n/g, '\n').split('\n').filter((line) => !line.startsWith('REMARK 950 MOLECULEPILOT'))
  const removedSerials = new Set<number>()
  const warnings: string[] = []

  const removeAtoms = (predicate: (atom: AtomRecord) => boolean) => {
    lines = lines.filter((line) => {
      const atom = parseAtom(line)
      if (!atom || !predicate(atom)) return true
      removedSerials.add(atom.serial)
      return false
    })
  }

  for (const operation of operations) {
    const [command, ...parts] = operation.split(':')
    if (command === 'remove_waters') removeAtoms(isWater)
    if (command === 'remove_ligand') removeAtoms((atom) => atom.record === 'HETATM' && atom.residueName === parts[0])
    if (command === 'keep_ligand') {
      const [ligandName, ligandChain, ligandResidue] = parts
      removeAtoms((atom) => !(
        atom.record === 'HETATM'
        && atom.residueName === ligandName
        && !isWater(atom)
        && (!ligandChain || (atom.chain === ligandChain && atom.residueNumber === Number(ligandResidue)))
      ))
    }
    if (command === 'keep_ligand_shell') {
      const hasResidueSelector = parts.length === 5
      const ligandName = parts[0]
      const ligandChain = hasResidueSelector ? parts[1] : null
      const ligandResidue = hasResidueSelector ? Number(parts[2]) : null
      const minSquared = Number(parts.at(-2)) ** 2
      const maxSquared = Number(parts.at(-1)) ** 2
      const atoms = lines.map(parseAtom).filter((atom): atom is AtomRecord => !!atom)
      const ligandAtoms = atoms.filter((atom) => atom.record === 'HETATM' && atom.residueName === ligandName && !isWater(atom) && (!ligandChain || (atom.chain === ligandChain && atom.residueNumber === ligandResidue)))
      if (!ligandAtoms.length) {
        warnings.push(`The ${ligandName} shell was not isolated because that ligand was not found.`)
      } else {
        const keptResidues = new Set<string>()
        for (const atom of atoms) {
          if (atom.record !== 'ATOM') continue
          const nearestSquared = Math.min(...ligandAtoms.map((ligandAtom) => {
            const dx = atom.x - ligandAtom.x
            const dy = atom.y - ligandAtom.y
            const dz = atom.z - ligandAtom.z
            return dx * dx + dy * dy + dz * dz
          }))
          if (nearestSquared >= minSquared && nearestSquared <= maxSquared) keptResidues.add(`${atom.chain}:${atom.residueNumber}`)
        }
        removeAtoms((atom) => !(
          (atom.record === 'HETATM' && atom.residueName === ligandName && !isWater(atom) && (!ligandChain || (atom.chain === ligandChain && atom.residueNumber === ligandResidue)))
          || (atom.record === 'ATOM' && keptResidues.has(`${atom.chain}:${atom.residueNumber}`))
        ))
      }
    }
    if (command === 'remove_chain') removeAtoms((atom) => atom.chain === parts[0])
    if (command === 'keep_chain') removeAtoms((atom) => atom.chain !== parts[0])
    if (command === 'remove_residue') removeAtoms((atom) => atom.chain === parts[0] && atom.residueNumber === Number(parts[1]))
    if (command === 'keep_binding_site') {
      if (basePdbId.toUpperCase() !== '1IEP') warnings.push('The curated 5 Å binding-site selection is available only for bundled PDB 1IEP.')
      else removeAtoms((atom) => !(
        (atom.chain === 'A' && SITE_RESIDUES_1IEP.has(atom.residueNumber))
        || (atom.chain === 'A' && atom.residueName === 'STI' && atom.residueNumber === 201)
      ))
    }
    if (command === 'translate_ligand') {
      const ligand = parts[0]
      const offset = parts.slice(1).map(Number) as [number, number, number]
      lines = lines.map((line) => {
        const atom = parseAtom(line)
        return atom?.record === 'HETATM' && atom.residueName === ligand ? replaceCoordinate(line, offset) : line
      })
      warnings.push('Translated coordinates are a geometric edit, not a minimized or validated binding pose.')
    }
    if (command === 'add_water') {
      const atoms = lines.map(parseAtom).filter((atom): atom is AtomRecord => !!atom)
      const serial = Math.max(0, ...atoms.map((atom) => atom.serial)) + 1
      const residueNumber = Math.max(0, ...atoms.filter(isWater).map((atom) => atom.residueNumber)) + 1
      const [x, y, z] = parts.map(Number)
      const atomLine = makeAtomLine({ record: 'HETATM', serial, atomName: 'O', residueName: 'HOH', chain: 'W', residueNumber, x, y, z, element: 'O' })
      const endIndex = Math.max(0, lines.findIndex((line) => line.trim() === 'END'))
      lines.splice(endIndex, 0, atomLine)
      warnings.push('Added water has user/AI-supplied coordinates and has not been energetically optimized.')
    }
    if (command === 'add_hydrogen') {
      const parentSerial = Number(parts[0])
      const parent = lines.map(parseAtom).find((atom) => atom?.serial === parentSerial)
      if (!parent) {
        warnings.push(`Hydrogen was not added because parent serial ${parentSerial} was not found.`)
      } else {
        const atoms = lines.map(parseAtom).filter((atom): atom is AtomRecord => !!atom)
        const serial = Math.max(0, ...atoms.map((atom) => atom.serial)) + 1
        const [x, y, z] = parts.slice(1).map(Number)
        const atomLine = makeAtomLine({ ...parent, serial, atomName: 'H', x, y, z, element: 'H' })
        const endIndex = Math.max(0, lines.findIndex((line) => line.trim() === 'END'))
        lines.splice(endIndex, 0, atomLine, `CONECT${String(parentSerial).padStart(5)}${String(serial).padStart(5)}`)
        warnings.push('Added hydrogen uses explicit supplied coordinates; protonation state and geometry have not been validated.')
      }
    }
  }

  lines = cleanConect(lines, removedSerials).filter((line) => !line.startsWith('MASTER'))
  if (operations.some((operation) => operation.startsWith('remove_') || operation.startsWith('keep_'))) {
    warnings.push('Atom and CONECT records were updated; inherited experimental header/sequence annotations may still describe the source deposition.')
  }
  const endIndex = lines.findIndex((line) => line.trim() === 'END')
  const remarks = operations.map((operation, index) => `REMARK 950 MOLECULEPILOT EDIT ${String(index + 1).padStart(2, '0')} ${operation}`)
  if (endIndex >= 0) lines.splice(endIndex, 0, ...remarks)
  else lines.push(...remarks, 'END')
  const pdb = `${lines.join('\n').replace(/\n+$/g, '')}\n`

  return {
    pdb,
    operations,
    before,
    after: getPdbStats(pdb),
    descriptions: operations.map(describePdbEditOperation),
    warnings,
  }
}
