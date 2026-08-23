import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { applyPdbEdits } from '@/lib/pdb-editing'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const BUNDLED_STRUCTURES: Record<string, string> = {
  '1IEP': '1IEP.pdb',
  '1CRN': '1CRN.pdb',
}

function safeBase(value: unknown) {
  const pdbId = typeof value === 'string' ? value.trim().toUpperCase() : ''
  return BUNDLED_STRUCTURES[pdbId] ? pdbId : null
}

async function readBundledPdb(pdbId: string) {
  return readFile(path.join(process.cwd(), 'public', 'structures', BUNDLED_STRUCTURES[pdbId]), 'utf8')
}

function encodeOperations(operations: string[]) {
  return Buffer.from(JSON.stringify(operations), 'utf8').toString('base64url')
}

function decodeOperations(value: string | null): unknown[] {
  if (!value || value.length > 4_000) return []
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const basePdbId = safeBase(url.searchParams.get('base'))
  if (!basePdbId) return Response.json({ message: 'Choose a supported bundled PDB entry.' }, { status: 400 })
  const source = await readBundledPdb(basePdbId)
  const result = applyPdbEdits(source, decodeOperations(url.searchParams.get('ops')), basePdbId)
  return new Response(result.pdb, {
    headers: {
      'Content-Type': 'chemical/x-pdb; charset=utf-8',
      'Content-Disposition': `inline; filename="${basePdbId}-moleculepilot.pdb"`,
      'Cache-Control': 'no-store',
    },
  })
}

export async function POST(request: Request) {
  let body: { basePdbId?: unknown; operations?: unknown }
  try {
    body = (await request.json()) as typeof body
  } catch {
    return Response.json({ message: 'Send valid JSON.' }, { status: 400 })
  }
  const basePdbId = safeBase(body.basePdbId)
  if (!basePdbId) return Response.json({ message: 'Choose a supported bundled PDB entry.' }, { status: 400 })
  const operations = Array.isArray(body.operations) ? body.operations : []
  const source = await readBundledPdb(basePdbId)
  const result = applyPdbEdits(source, operations, basePdbId)
  if (!result.operations.length) return Response.json({ message: 'No valid coordinate-edit operation was supplied.' }, { status: 400 })
  const encoded = encodeOperations(result.operations)
  const coordinateSha256 = createHash('sha256').update(result.pdb).digest('hex')
  return Response.json({
    basePdbId,
    structureUrl: `/api/structure?base=${basePdbId}&ops=${encoded}`,
    coordinateSha256,
    operations: result.operations,
    descriptions: result.descriptions,
    warnings: result.warnings,
    before: result.before,
    after: result.after,
  })
}

