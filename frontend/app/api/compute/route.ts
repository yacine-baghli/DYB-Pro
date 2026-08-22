import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { isLocalComputeToolId, LOCAL_COMPUTE_TOOLS, type ComputeJobResult } from '@/lib/compute'
import { applyPdbEdits, getPdbStats } from '@/lib/pdb-editing'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const execFileAsync = promisify(execFile)
const JOBS_ROOT = path.join(process.cwd(), 'compute', 'jobs')
const PYTHON = process.env.MOLECULEPILOT_PYTHON ?? path.join(process.cwd(), '.compute', 'env', 'bin', 'python')
const ENGINE = path.join(process.cwd(), 'compute', 'engine.py')
const BUNDLED_STRUCTURES: Record<string, string> = { '1IEP': '1IEP.pdb', '1CRN': '1CRN.pdb' }
const TOOL_TIMEOUTS: Record<string, number> = { status: 30_000, prepare_protein: 180_000, prepare_ligand: 90_000, dock: 600_000, md: 600_000 }

type ComputePayload = {
  tool?: unknown
  pdbId?: unknown
  structureUrl?: unknown
  operations?: unknown
  smiles?: unknown
  parameters?: unknown
}

function normalizeParameters(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const input = value as Record<string, unknown>
  const output: Record<string, number | boolean | number[]> = {}
  if (typeof input.ph === 'number' && input.ph >= 0 && input.ph <= 14) output.ph = input.ph
  if (typeof input.keepWater === 'boolean') output.keepWater = input.keepWater
  if (typeof input.rebuildMissingResidues === 'boolean') output.rebuildMissingResidues = input.rebuildMissingResidues
  if (typeof input.exhaustiveness === 'number') output.exhaustiveness = Math.round(Math.min(32, Math.max(1, input.exhaustiveness)))
  if (typeof input.poses === 'number') output.poses = Math.round(Math.min(20, Math.max(1, input.poses)))
  if (typeof input.boxSize === 'number') output.boxSize = Math.min(40, Math.max(12, input.boxSize))
  if (Array.isArray(input.center) && input.center.length === 3 && input.center.every((item) => typeof item === 'number' && Number.isFinite(item))) output.center = input.center as number[]
  if (typeof input.steps === 'number') output.steps = Math.round(Math.min(100_000, Math.max(100, input.steps)))
  if (typeof input.temperature === 'number') output.temperature = Math.min(400, Math.max(250, input.temperature))
  if (typeof input.reportInterval === 'number') output.reportInterval = Math.round(Math.min(10_000, Math.max(10, input.reportInterval)))
  return output
}

async function bundledPdb(pdbId: string) {
  const filename = BUNDLED_STRUCTURES[pdbId]
  if (!filename) throw new Error('This local compute build supports bundled PDB 1IEP and 1CRN inputs.')
  return readFile(path.join(process.cwd(), 'public', 'structures', filename), 'utf8')
}

async function resolveInputPdb(pdbId: string, structureUrl: unknown, operations: unknown) {
  if (typeof structureUrl === 'string' && structureUrl.startsWith('/api/compute/artifact?')) {
    const url = new URL(structureUrl, 'http://127.0.0.1')
    const job = url.searchParams.get('job') ?? ''
    const name = url.searchParams.get('name') ?? ''
    if (/^[0-9a-f-]{36}$/.test(job) && /^[A-Za-z0-9._-]+\.pdb$/.test(name)) {
      return readFile(path.join(JOBS_ROOT, job, name), 'utf8')
    }
  }
  const source = await bundledPdb(pdbId)
  return applyPdbEdits(source, Array.isArray(operations) ? operations : [], pdbId).pdb
}

function parseEngineOutput(stdout: string) {
  const line = stdout.trim().split(/\r?\n/).at(-1)
  if (!line) throw new Error('The local engine returned no result.')
  return JSON.parse(line) as Record<string, unknown>
}

function selectedLigandCenter(pdb: string) {
  const points = pdb.split(/\r?\n/).flatMap((line): Array<[number, number, number]> => {
    if (!line.startsWith('HETATM') || line.slice(17, 20).trim() !== 'STI' || line.slice(21, 22).trim() !== 'A' || Number.parseInt(line.slice(22, 26), 10) !== 201) return []
    const point: [number, number, number] = [Number(line.slice(30, 38)), Number(line.slice(38, 46)), Number(line.slice(46, 54))]
    return point.every(Number.isFinite) ? [point] : []
  })
  if (!points.length) return undefined
  return [0, 1, 2].map((axis) => Number((points.reduce((sum, point) => sum + point[axis], 0) / points.length).toFixed(3)))
}

export async function GET() {
  try {
    const jobId = `status-${randomUUID()}`
    const jobDir = path.join(JOBS_ROOT, jobId)
    await mkdir(jobDir, { recursive: true })
    const inputPath = path.join(jobDir, 'input.json')
    await writeFile(inputPath, JSON.stringify({ tool: 'status' }))
    const { stdout } = await execFileAsync(PYTHON, [ENGINE, '--job-dir', jobDir, '--input', inputPath], { timeout: TOOL_TIMEOUTS.status, maxBuffer: 2_000_000 })
    const result = parseEngineOutput(stdout)
    await rm(jobDir, { recursive: true, force: true })
    return Response.json({ ready: true, tools: LOCAL_COMPUTE_TOOLS, ...result })
  } catch {
    return Response.json({ ready: false, tools: LOCAL_COMPUTE_TOOLS, message: 'Install the isolated environment from compute/environment.yml to enable local engines.' }, { status: 503 })
  }
}

export async function POST(request: Request) {
  let payload: ComputePayload
  try {
    payload = (await request.json()) as ComputePayload
  } catch {
    return Response.json({ message: 'Send valid JSON.' }, { status: 400 })
  }
  if (!isLocalComputeToolId(payload.tool)) return Response.json({ message: 'Choose a supported local compute tool.' }, { status: 400 })
  const pdbId = typeof payload.pdbId === 'string' ? payload.pdbId.trim().toUpperCase() : '1IEP'
  if (!BUNDLED_STRUCTURES[pdbId]) return Response.json({ message: 'Choose bundled PDB 1IEP or 1CRN.' }, { status: 400 })
  const smiles = typeof payload.smiles === 'string' ? payload.smiles.trim().slice(0, 2_000) : ''
  if ((payload.tool === 'prepare_ligand' || payload.tool === 'dock') && !smiles) return Response.json({ message: 'The current local SMILES input is required for this tool.' }, { status: 400 })

  const jobId = randomUUID()
  const jobDir = path.join(JOBS_ROOT, jobId)
  try {
    await mkdir(jobDir, { recursive: true })
    let inputPdb = await resolveInputPdb(pdbId, payload.structureUrl, payload.operations)
    if (payload.tool !== 'prepare_ligand' && !inputPdb.split(/\r?\n/).some((line) => line.startsWith('ATOM  '))) inputPdb = await bundledPdb(pdbId)
    const parameters = normalizeParameters(payload.parameters)
    if (payload.tool === 'dock' && !parameters.center) parameters.center = selectedLigandCenter(await bundledPdb(pdbId)) ?? []
    const structurePath = path.join(jobDir, 'input-structure.pdb')
    const inputPath = path.join(jobDir, 'input.json')
    await writeFile(structurePath, inputPdb)
    await writeFile(inputPath, JSON.stringify({ tool: payload.tool, structurePath, smiles, parameters }))
    let stdout = ''
    try {
      const result = await execFileAsync(PYTHON, [ENGINE, '--job-dir', jobDir, '--input', inputPath], {
        timeout: TOOL_TIMEOUTS[payload.tool],
        maxBuffer: 8_000_000,
        env: { ...process.env, PYTHONNOUSERSITE: '1' },
      })
      stdout = result.stdout
    } catch (engineError) {
      const engineStdout = typeof engineError === 'object' && engineError && 'stdout' in engineError ? String((engineError as { stdout?: unknown }).stdout ?? '') : ''
      if (engineStdout.trim()) {
        const detail = parseEngineOutput(engineStdout)
        if (typeof detail.message === 'string') throw new Error(detail.message)
      }
      throw engineError
    }
    const raw = parseEngineOutput(stdout)
    if (typeof raw.message === 'string' && raw.error) throw new Error(raw.message)
    const rawArtifacts = Array.isArray(raw.artifacts) ? raw.artifacts : []
    const artifacts = rawArtifacts.flatMap((candidate) => {
      if (!candidate || typeof candidate !== 'object') return []
      const item = candidate as Record<string, unknown>
      const name = typeof item.name === 'string' && /^[A-Za-z0-9._-]+$/.test(item.name) ? item.name : ''
      if (!name) return []
      return [{ ...item, name, url: `/api/compute/artifact?job=${jobId}&name=${encodeURIComponent(name)}` }]
    })
    const primaryPdb = typeof raw.primaryPdb === 'string' && artifacts.some((item) => item.name === raw.primaryPdb) ? raw.primaryPdb : undefined
    const primaryArtifact = primaryPdb ? artifacts.find((item) => item.name === primaryPdb) : undefined
    const primarySha256 = primaryArtifact && typeof (primaryArtifact as Record<string, unknown>).sha256 === 'string' ? (primaryArtifact as Record<string, string>).sha256 : undefined
    const coordinateStats = primaryPdb ? getPdbStats(await readFile(path.join(jobDir, primaryPdb), 'utf8')) : undefined
    const result: ComputeJobResult = {
      jobId,
      tool: payload.tool,
      summary: typeof raw.summary === 'string' ? raw.summary : `${payload.tool} completed locally.`,
      metrics: raw.metrics && typeof raw.metrics === 'object' ? raw.metrics as Record<string, unknown> : {},
      artifacts: artifacts as ComputeJobResult['artifacts'],
      warnings: Array.isArray(raw.warnings) ? raw.warnings.filter((item): item is string => typeof item === 'string').slice(0, 8) : [],
      engineVersions: raw.engineVersions && typeof raw.engineVersions === 'object' ? raw.engineVersions as Record<string, string> : {},
      totalRuntimeSeconds: typeof raw.totalRuntimeSeconds === 'number' ? raw.totalRuntimeSeconds : 0,
      primaryPdb,
      primaryStructureUrl: primaryPdb ? `/api/compute/artifact?job=${jobId}&name=${encodeURIComponent(primaryPdb)}` : undefined,
      coordinateSha256: primarySha256,
      coordinateStats,
    }
    await writeFile(path.join(jobDir, 'result.json'), JSON.stringify(result, null, 2))
    return Response.json(result)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The local compute job failed.'
    return Response.json({ jobId, message: message.replaceAll(jobDir, '[job]') }, { status: 500 })
  }
}
