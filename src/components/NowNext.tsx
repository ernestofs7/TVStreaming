import { useEffect, useState } from 'react'
import { getNowNext } from '../lib/epg'
import type { Programme } from '../lib/xmltv'

const fmt = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit' })

export function NowNext({
  channelId,
  refreshKey,
  compact = false,
}: {
  channelId: string
  refreshKey: number
  compact?: boolean
}) {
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
  if (!current && !next) {
    return compact ? null : (
      <p className="px-4 pb-4 text-xs text-zinc-600">Sin información de programación para este canal.</p>
    )
  }
  const pct = current
    ? Math.min(100, Math.max(0, ((Date.now() - current.start) / (current.stop - current.start)) * 100))
    : 0

  return (
    <div className={`space-y-3 text-sm ${compact ? '' : 'border-t border-line p-4'}`}>
      {current && (
        <div>
          <div className="mb-1 flex items-center gap-2">
            <span className="rounded bg-live/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-live">
              Ahora
            </span>
            <span className="text-xs text-zinc-500">
              {fmt.format(current.start)} – {fmt.format(current.stop)}
            </span>
          </div>
          <div className="truncate font-medium text-zinc-100">{current.title || 'Sin título'}</div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-raised">
            <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
          </div>
          {current.desc && !compact && (
            <p className="mt-2 line-clamp-3 text-zinc-400">{current.desc}</p>
          )}
        </div>
      )}
      {next && (
        <div className="flex items-baseline gap-2 text-zinc-400">
          <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-zinc-500">Luego</span>
          <span className="shrink-0 text-xs text-zinc-500">{fmt.format(next.start)}</span>
          <span className="truncate">{next.title}</span>
        </div>
      )}
    </div>
  )
}
