import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const JOBS_ROOT = path.join(process.cwd(), 'compute', 'jobs')
const CONTENT_TYPES: Record<string, string> = {
  '.pdb': 'chemical/x-pdb; charset=utf-8',
  '.pdbqt': 'text/plain; charset=utf-8',
  '.sdf': 'chemical/x-mdl-sdfile; charset=utf-8',
  '.dcd': 'application/octet-stream',
  '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const job = url.searchParams.get('job') ?? ''
  const name = url.searchParams.get('name') ?? ''
  if (!/^[0-9a-f-]{36}$/.test(job) || !/^[A-Za-z0-9._-]+$/.test(name)) return Response.json({ message: 'Invalid artifact identifier.' }, { status: 400 })
  const filename = path.join(JOBS_ROOT, job, name)
  try {
    const details = await stat(filename)
    if (!details.isFile() || details.size > 250_000_000) throw new Error('Invalid artifact.')
    const contents = await readFile(filename)
    return new Response(contents, {
      headers: {
        'Content-Type': CONTENT_TYPES[path.extname(name).toLowerCase()] ?? 'application/octet-stream',
        'Content-Disposition': `inline; filename="${name}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch {
    return Response.json({ message: 'Artifact not found.' }, { status: 404 })
  }
}
