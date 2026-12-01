import { useEffect, useState } from 'react'
import { getNowNext } from '../lib/epg'
import type { Programme } from '../lib/xmltv'

const fmt = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit' })

export function NowNext({ channelId, refreshKey }: { channelId: string; refreshKey: number }) {
  const [data, setData] = useState<{ current: Programme | null; next: Programme | null }>({
    current: null,
    next: null,
  })
  const [tick, setTick] = useState(0)

  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 60000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    let cancelled = false
    void getNowNext(channelId).then((d) => !cancelled && setData(d))
    return () => {
      cancelled = true
    }
  }, [channelId, refreshKey, tick])

  const { current, next } = data
  if (!current && !next) return null
  const pct = current
    ? Math.min(100, Math.max(0, ((Date.now() - current.start) / (current.stop - current.start)) * 100))
    : 0

  return (
    <div className="px-3 pb-3 space-y-2 text-sm">
      {current && (
        <div>
          <div className="flex justify-between gap-2">
            <span className="font-medium truncate">{current.title || 'Sin título'}</span>
            <span className="text-zinc-400 shrink-0">
              {fmt.format(current.start)} – {fmt.format(current.stop)}
            </span>
          </div>
          <div className="h-1 mt-1 rounded bg-zinc-800">
            <div className="h-1 rounded bg-sky-500" style={{ width: `${pct}%` }} />
          </div>
          {current.desc && <p className="mt-1 text-zinc-400 line-clamp-3">{current.desc}</p>}
        </div>
      )}
      {next && (
        <div className="text-zinc-400">
          <span className="text-zinc-500">A continuación · {fmt.format(next.start)}</span> {next.title}
        </div>
      )}
    </div>
  )
}
