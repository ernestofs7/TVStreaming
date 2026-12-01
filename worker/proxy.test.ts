import { afterEach, describe, expect, it, vi } from 'vitest'
import proxy from './proxy'

const call = (target: string | null, init?: RequestInit & { env?: { ALLOWED_ORIGIN?: string } }) => {
  const url = 'https://proxy.test/' + (target === null ? '' : `?url=${encodeURIComponent(target)}`)
  const { env, ...rest } = init ?? {}
  return proxy.fetch(new Request(url, rest), env ?? {})
}

afterEach(() => vi.unstubAllGlobals())

describe('proxy', () => {
  it('rejects a missing or invalid url', async () => {
    expect((await call(null)).status).toBe(400)
    expect((await call('not a url')).status).toBe(400)
  })

  it('only allows http(s)', async () => {
    expect((await call('file:///etc/passwd')).status).toBe(400)
    expect((await call('ftp://example.com/x')).status).toBe(400)
  })

  it.each([
    'http://localhost/x',
    'http://foo.localhost/x',
    'http://127.0.0.1/x',
    'http://2130706433/x', // decimal form of 127.0.0.1, normalized by URL
    'http://10.1.2.3/x',
    'http://192.168.0.10/x',
    'http://172.16.5.5/x',
    'http://169.254.169.254/latest/meta-data',
    'http://[::1]/x',
    'http://printer.local/x',
  ])('blocks private target %s', async (target) => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    expect((await call(target)).status).toBe(403)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('proxies public urls and adds CORS headers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('#EXTM3U', { status: 200, headers: { 'Content-Type': 'audio/x-mpegurl' } })),
    )
    const r = await call('https://example.com/list.m3u')
    expect(r.status).toBe(200)
    expect(await r.text()).toBe('#EXTM3U')
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(r.headers.get('Content-Type')).toBe('audio/x-mpegurl')
  })

  it('refuses oversized responses', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('x', { headers: { 'Content-Length': String(500 * 1024 * 1024) } })),
    )
    expect((await call('https://example.com/huge.xml')).status).toBe(413)
  })

  it('restricts origin when ALLOWED_ORIGIN is set', async () => {
    const env = { ALLOWED_ORIGIN: 'https://app.example' }
    expect((await call('https://example.com/a', { env, headers: { Origin: 'https://evil.example' } })).status).toBe(403)
    vi.stubGlobal('fetch', vi.fn(async () => new Response('ok')))
    const ok = await call('https://example.com/a', { env, headers: { Origin: 'https://app.example' } })
    expect(ok.status).toBe(200)
    expect(ok.headers.get('Access-Control-Allow-Origin')).toBe('https://app.example')
  })

  it('accepts a comma-separated ALLOWED_ORIGIN list', async () => {
    const env = { ALLOWED_ORIGIN: 'https://app.example, http://localhost:5173' }
    vi.stubGlobal('fetch', vi.fn(async () => new Response('ok')))
    const r = await call('https://example.com/a', { env, headers: { Origin: 'http://localhost:5173' } })
    expect(r.status).toBe(200)
    expect(r.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173')
    expect((await call('https://example.com/a', { env, headers: { Origin: 'https://evil.example' } })).status).toBe(403)
  })

  it('answers preflight and rejects other methods', async () => {
    expect((await call('https://example.com/a', { method: 'OPTIONS' })).status).toBe(204)
    expect((await call('https://example.com/a', { method: 'POST' })).status).toBe(405)
  })
})
