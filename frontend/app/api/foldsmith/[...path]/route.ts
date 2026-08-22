import type { NextRequest } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const BACKEND = (process.env.FOLDSMITH_BACKEND_URL ?? 'http://127.0.0.1:8320').replace(/\/$/, '')
const API_KEY = process.env.FOLDSMITH_API_KEY ?? 'foldsmith-demo-scientist'

type RouteContext = { params: Promise<{ path: string[] }> }

async function forward(request: NextRequest, context: RouteContext) {
  const { path } = await context.params
  if (!path.length || path.some((segment) => !/^[A-Za-z0-9._-]+$/.test(segment))) {
    return Response.json({ message: 'Invalid Foldsmith API path.' }, { status: 400 })
  }

  const upstreamUrl = new URL(`${BACKEND}/api/${path.join('/')}`)
  request.nextUrl.searchParams.forEach((value, key) => upstreamUrl.searchParams.append(key, value))
  const headers = new Headers()
  const contentType = request.headers.get('content-type')
  if (contentType) headers.set('content-type', contentType)
  headers.set('x-api-key', API_KEY)

  try {
    const upstream = await fetch(upstreamUrl, {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : await request.arrayBuffer(),
      cache: 'no-store',
      signal: AbortSignal.timeout(120_000),
    })
    const responseHeaders = new Headers({
      'Cache-Control': 'private, no-store',
      'Content-Type': upstream.headers.get('content-type') ?? 'application/octet-stream',
    })
    const disposition = upstream.headers.get('content-disposition')
    if (disposition) responseHeaders.set('Content-Disposition', disposition)
    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders })
  } catch {
    return Response.json(
      { message: 'The integrated Foldsmith design engine is not running locally.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}

export const GET = forward
export const POST = forward
export const PATCH = forward
export const DELETE = forward
