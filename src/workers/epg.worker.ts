import { clearProgrammes, putProgrammes, setEpgMeta } from '../lib/db'
import { PROXY_URL, viaProxy } from '../lib/net'
import { ChannelMatcher, XmltvScanner, type MatchTarget, type Programme } from '../lib/xmltv'

export interface EpgJob {
  source: string | File
  channels: MatchTarget[]
  /** only keep programmes overlapping [from, to] (epoch ms) */
  from: number
  to: number
}

export type EpgMessage =
  | { type: 'progress'; matched: number; kept: number }
  | { type: 'done'; matched: number; kept: number; scanned: number }
  | { type: 'error'; message: string }

const post = (m: EpgMessage) => postMessage(m)

async function openSource(source: string | File): Promise<ReadableStream<Uint8Array>> {
  if (typeof source !== 'string') return source.stream() as ReadableStream<Uint8Array>
  let res: Response
  try {
    res = await fetch(source)
  } catch (err) {
    if (!PROXY_URL) throw new Error(`No se pudo descargar la guía (¿CORS?). Configurá el proxy o subí el archivo. (${String(err)})`)
    res = await fetch(viaProxy(source))
  }
  if (!res.ok) throw new Error(`HTTP ${res.status} al descargar la guía`)
  if (!res.body) throw new Error('Respuesta vacía')
  return res.body
}

/** Detects gzip by magic bytes (works for .xml.gz and for servers that lie about it). */
async function toTextStream(raw: ReadableStream<Uint8Array>): Promise<ReadableStream<string>> {
  const reader = raw.getReader()
  const first = await reader.read()
  const isGz = !first.done && first.value[0] === 0x1f && first.value[1] === 0x8b
  let sentFirst = false
  const joined = new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      if (!sentFirst) {
        sentFirst = true
        if (!first.done) return ctrl.enqueue(first.value)
      }
      const r = await reader.read()
      if (r.done) ctrl.close()
      else ctrl.enqueue(r.value)
    },
    cancel: (reason) => reader.cancel(reason),
  })
  const bytes = isGz
    ? joined.pipeThrough(new DecompressionStream('gzip') as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)
    : joined
  return bytes.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>)
}

async function run(job: EpgJob) {
  const matcher = new ChannelMatcher(job.channels)
  const matchedChannels = new Set<string>()
  let batch: Programme[] = []
  let kept = 0
  let scanned = 0
  let lastPost = 0

  await clearProgrammes()

  const scanner = new XmltvScanner(
    (c) => matcher.resolve(c.id, c.names),
    (p) => {
      scanned++
      if (p.stop <= job.from || p.start >= job.to) return
      const ids = matcher.resolve(p.channel)
      for (const ch of ids) {
        matchedChannels.add(ch)
        batch.push({ ch, start: p.start, stop: p.stop, title: p.title, desc: p.desc })
        kept++
      }
    },
  )

  const reader = (await toTextStream(await openSource(job.source))).getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    scanner.push(value)
    if (batch.length >= 5000) {
      const b = batch
      batch = []
      await putProgrammes(b)
    }
    const now = Date.now()
    if (now - lastPost > 300) {
      lastPost = now
      post({ type: 'progress', matched: matchedChannels.size, kept })
    }
  }
  if (batch.length) await putProgrammes(batch)

  const source = typeof job.source === 'string' ? job.source : job.source.name
  await setEpgMeta({ source, updatedAt: Date.now(), matched: matchedChannels.size, kept })
  post({ type: 'done', matched: matchedChannels.size, kept, scanned })
}

self.onmessage = (e: MessageEvent<EpgJob>) => {
  run(e.data).catch((err) => post({ type: 'error', message: err instanceof Error ? err.message : String(err) }))
}
