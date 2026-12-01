/**
 * Minimal CORS proxy for Cloudflare Workers.
 * GET /?url=<encoded http(s) url>
 *
 * Use it for M3U / XMLTV / manifests only. Do NOT route video segments through it
 * (bandwidth + free-plan limits).
 *
 * Set ALLOWED_ORIGIN (e.g. "https://tuapp.pages.dev") in the Worker vars to restrict use.
 */
export interface Env {
  ALLOWED_ORIGIN?: string
}

const MAX_BYTES = 100 * 1024 * 1024
const PRIVATE_HOST =
  /^(localhost|.*\.localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[?::1?\]?|\[?f[cd][0-9a-f]{2}:.*)$/i

function cors(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Expose-Headers': 'Content-Length, Content-Type, ETag, Last-Modified',
    Vary: 'Origin',
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const reqOrigin = req.headers.get('Origin') ?? ''
    // ALLOWED_ORIGIN: one origin or a comma-separated list, e.g. "https://user.github.io,http://localhost:5173"
    const allowedList = (env.ALLOWED_ORIGIN ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    if (allowedList.length && reqOrigin && !allowedList.includes(reqOrigin)) {
      return new Response('Forbidden origin', { status: 403 })
    }
    const headers = cors(allowedList.length ? (reqOrigin || allowedList[0]) : '*')

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (req.method !== 'GET') return new Response('Method not allowed', { status: 405, headers })

    const target = new URL(req.url).searchParams.get('url')
    if (!target) return new Response('Missing url', { status: 400, headers })

    let u: URL
    try {
      u = new URL(target)
    } catch {
      return new Response('Invalid url', { status: 400, headers })
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      return new Response('Only http(s) allowed', { status: 400, headers })
    }
    if (PRIVATE_HOST.test(u.hostname)) {
      return new Response('Target not allowed', { status: 403, headers })
    }

    const upstream = await fetch(u.toString(), {
      headers: { 'User-Agent': 'Mozilla/5.0 (TVStreaming proxy)' },
      redirect: 'follow',
    })

    const len = Number(upstream.headers.get('Content-Length') ?? 0)
    if (len > MAX_BYTES) return new Response('Too large', { status: 413, headers })

    const out = new Headers(headers)
    for (const h of ['Content-Type', 'ETag', 'Last-Modified', 'Content-Length', 'Content-Encoding']) {
      const v = upstream.headers.get(h)
      if (v) out.set(h, v)
    }
    return new Response(upstream.body, { status: upstream.status, headers: out })
  },
}
