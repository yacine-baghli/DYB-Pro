import { describe, expect, it } from 'vitest'
import { parsePdbResidueInventory, summarizePdbResidueInventory } from '@/lib/pdb-context'

const pdb = [
  'ATOM      1  N   TYR A 232      10.000  11.000  12.000  1.00 20.00           N',
  'ATOM      2  CA  TYR A 232      11.000  11.000  12.000  1.00 20.00           C',
  'ATOM      3  N   TYR A 253      12.000  11.000  12.000  1.00 20.00           N',
  'ATOM      4  CA  GLY B  12      13.000  11.000  12.000  1.00 20.00           C',
  'HETATM    5  C1  STI A 201      14.000  11.000  12.000  1.00 20.00           C',
  'HETATM    6  O   HOH A 501      15.000  11.000  12.000  1.00 20.00           O',
].join('\n')

describe('PDB residue context', () => {
  it('builds an exact, water-free residue inventory for the agent', () => {
    expect(parsePdbResidueInventory(pdb)).toEqual([
      { record: 'ATOM', chain: 'B', residueName: 'GLY', residueNumber: 12, atomCount: 1 },
      { record: 'HETATM', chain: 'A', residueName: 'STI', residueNumber: 201, atomCount: 1 },
      { record: 'ATOM', chain: 'A', residueName: 'TYR', residueNumber: 232, atomCount: 2 },
      { record: 'ATOM', chain: 'A', residueName: 'TYR', residueNumber: 253, atomCount: 1 },
    ])
  })

  it('serializes chain and residue IDs without losing repeated residue types', () => {
    expect(summarizePdbResidueInventory(parsePdbResidueInventory(pdb)))
      .toBe('GLY B:12 | STI A:201 | TYR A:232,A:253')
  })
})
