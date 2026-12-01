import type { Channel } from './m3u'
import { getProgrammes } from './db'
import type { EpgMessage } from '../workers/epg.worker'

const HOUR = 3600000

export interface EpgResult {
  matched: number
  kept: number
}

/** Downloads/parses an XMLTV guide in a Web Worker and stores it in IndexedDB. */
export function importEpg(
  source: string | File,
  channels: Channel[],
  onProgress?: (matched: number, kept: number) => void,
): Promise<EpgResult> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../workers/epg.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<EpgMessage>) => {
      const m = e.data
      if (m.type === 'progress') onProgress?.(m.matched, m.kept)
      else if (m.type === 'done') {
        worker.terminate()
        resolve({ matched: m.matched, kept: m.kept })
      } else {
        worker.terminate()
        reject(new Error(m.message))
      }
    }
    worker.onerror = (e) => {
      worker.terminate()
      reject(new Error(e.message || 'Error en el worker de la guía'))
    }
    const now = Date.now()
    worker.postMessage({
      source,
      channels: channels.map((c) => ({ id: c.id, tvgId: c.tvgId, name: c.name })),
      from: now - 6 * HOUR,
      to: now + 48 * HOUR,
    })
  })
}

export async function getNowNext(channelId: string, now = Date.now()) {
  const list = (await getProgrammes(channelId, now, now + 12 * HOUR)).sort((a, b) => a.start - b.start)
  const current = list.find((p) => p.start <= now && p.stop > now) ?? null
  const next = list.find((p) => p.start >= (current?.stop ?? now)) ?? null
  return { current, next }
}
