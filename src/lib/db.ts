import { openDB, type DBSchema } from 'idb'
import type { Channel } from './m3u'
import type { Programme } from './xmltv'

interface TVDB extends DBSchema {
  kv: { key: string; value: unknown }
  programmes: { key: [string, number]; value: Programme }
}

export interface EpgMeta {
  source: string
  updatedAt: number
  matched: number
  kept: number
}

const dbPromise = openDB<TVDB>('tvstreaming', 2, {
  upgrade(db) {
    if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv')
    if (!db.objectStoreNames.contains('programmes')) {
      db.createObjectStore('programmes', { keyPath: ['ch', 'start'] })
    }
  },
})

export async function saveChannels(channels: Channel[], source: string) {
  const db = await dbPromise
  await db.put('kv', channels, 'channels')
  await db.put('kv', source, 'source')
}

export async function loadChannels(): Promise<{ channels: Channel[]; source: string } | null> {
  try {
    const db = await dbPromise
    const channels = (await db.get('kv', 'channels')) as Channel[] | undefined
    if (!channels?.length) return null
    return { channels, source: ((await db.get('kv', 'source')) as string) ?? '' }
  } catch {
    return null
  }
}

export async function clearProgrammes() {
  const db = await dbPromise
  await db.clear('programmes')
  await db.delete('kv', 'epgMeta')
}

export async function putProgrammes(items: Programme[]) {
  const db = await dbPromise
  const tx = db.transaction('programmes', 'readwrite')
  for (const p of items) void tx.store.put(p)
  await tx.done
}

export async function setEpgMeta(meta: EpgMeta) {
  const db = await dbPromise
  await db.put('kv', meta, 'epgMeta')
}

export async function getEpgMeta(): Promise<EpgMeta | null> {
  try {
    const db = await dbPromise
    return ((await db.get('kv', 'epgMeta')) as EpgMeta | undefined) ?? null
  } catch {
    return null
  }
}

/** Programmes of one channel overlapping [from, to]. */
export async function getProgrammes(ch: string, from: number, to: number): Promise<Programme[]> {
  const db = await dbPromise
  // starts up to 24h before `from` so long programmes that began earlier are included
  const all = await db.getAll('programmes', IDBKeyRange.bound([ch, from - 24 * 3600000], [ch, to]))
  return all.filter((p) => p.stop > from)
}
