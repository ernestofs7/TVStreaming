import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { getProgrammes } from '../lib/db'
import type { Channel } from '../lib/m3u'
import type { Programme } from '../lib/xmltv'
import { useFilteredChannels, useStore } from '../store'
import { ChannelFilters } from './ChannelFilters'
import { Logo } from './Logo'

const MIN = 60000
const HOUR = 60 * MIN
const LEFT = 176 // channel column width (px)
const ROW = 56
const HEAD = 32
const PPM = 5 // pixels per minute -> 150px per 30 min
const SPAN_HOURS = 30

const hm = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit' })
const dayHm = new Intl.DateTimeFormat('es-AR', { weekday: 'short', hour: '2-digit', minute: '2-digit' })

interface Selected {
  channel: Channel
  prog: Programme
}

interface RowProps {
  channel: Channel
  top: number
  winStart: number
  winEnd: number
  now: number
  active: boolean
  /** keyboard cursor time if the cursor is on this row */
  cursorT: number | null
  load: (id: string) => Promise<Programme[]>
  onPlay: (c: Channel) => void
  onSelect: (s: Selected) => void
}

function Row({ channel, top, winStart, winEnd, now, active, cursorT, load, onPlay, onSelect }: RowProps) {
  const [progs, setProgs] = useState<Programme[] | null>(null)

  useEffect(() => {
    let cancelled = false
    void load(channel.id).then((p) => !cancelled && setProgs(p))
    return () => {
      cancelled = true
    }
  }, [load, channel.id])

  const totalW = ((winEnd - winStart) / MIN) * PPM

  return (
    <div
      className="absolute left-0 flex border-b border-line/70"
      style={{ top, height: ROW, width: LEFT + totalW }}
    >
      <button
        onClick={() => onPlay(channel)}
        title={channel.name}
        className={`sticky left-0 z-20 flex items-center gap-2.5 border-r border-line px-2.5 text-left transition-colors ${active ? 'bg-[#16213a]' : 'bg-panel hover:bg-raised'}`}
        style={{ width: LEFT, height: ROW }}
      >
        <Logo src={channel.logo} name={channel.name} size={32} />
        <span className="min-w-0">
          {channel.chno && <span className="text-xs text-zinc-500 mr-1">{channel.chno}</span>}
          <span className="text-sm line-clamp-2 break-words">{channel.name}</span>
        </span>
      </button>

      <div className="relative" style={{ width: totalW, height: ROW }}>
        {progs && progs.length === 0 && (
          <div className="absolute inset-y-1 left-0 right-0 grid items-center text-xs text-zinc-600">
            <span className="sticky w-max px-3" style={{ left: LEFT }}>
              Sin información de programación
            </span>
          </div>
        )}
        {progs?.map((p) => {
          const s = Math.max(p.start, winStart)
          const e = Math.min(p.stop, winEnd)
          if (e <= s) return null
          const left = ((s - winStart) / MIN) * PPM
          const width = ((e - s) / MIN) * PPM
          const live = p.start <= now && p.stop > now
          const past = p.stop <= now
          return (
            <button
              key={p.start}
              onClick={() => (live ? onPlay(channel) : onSelect({ channel, prog: p }))}
              onDoubleClick={() => live && onSelect({ channel, prog: p })}
              title={`${p.title}\n${hm.format(p.start)} – ${hm.format(p.stop)}`}
              tabIndex={-1}
              className={`absolute top-1 bottom-1 text-left rounded border text-xs ${
                live
                  ? 'border-accent/60 bg-accent/20 hover:bg-accent/30'
                  : past
                    ? 'border-line/60 bg-raised/40 text-zinc-500 hover:bg-raised'
                    : 'border-line bg-raised hover:bg-[#212736]'
              } ${cursorT !== null && p.start <= cursorT && cursorT < p.stop ? 'z-10 ring-2 ring-white/80' : ''}`}
              // clip-path (not overflow:hidden) so the inner title can stick to the visible left edge
              style={{ left, width: Math.max(width - 2, 2), clipPath: 'inset(0)' }}
            >
              <div className="sticky px-2 py-1" style={{ left: LEFT, maxWidth: Math.max(width - 2, 2) }}>
                <div className="truncate font-medium">{p.title || 'Sin título'}</div>
                <div className="truncate text-[10px] opacity-70">
                  {hm.format(p.start)} – {hm.format(p.stop)}
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function EpgGrid({ version }: { version: number }) {
  const channels = useFilteredChannels()
  const current = useStore((s) => s.current)
  const play = useStore((s) => s.play)
  const scrollRef = useRef<HTMLDivElement>(null)
  const [now, setNow] = useState(() => Date.now())
  const [selected, setSelected] = useState<Selected | null>(null)
  const [cursor, setCursor] = useState<{ row: number; t: number }>(() => ({
    row: Math.max(0, channels.findIndex((c) => c.id === useStore.getState().current?.id)),
    t: Date.now(),
  }))

  // Timeline starts 3h before "now" (rounded to 30 min) and spans SPAN_HOURS.
  const win = useMemo(() => {
    const t = Date.now()
    const start = Math.floor((t - 3 * HOUR) / (30 * MIN)) * 30 * MIN
    return { start, end: start + SPAN_HOURS * HOUR }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version])

  // Per-(version, window) cache of per-channel queries, so rows that scroll back into view are instant.
  const cache = useRef<{ key: string; map: Map<string, Promise<Programme[]>> }>({
    key: '',
    map: new Map(),
  })
  const load = useCallback(
    (id: string) => {
      const key = `${version}|${win.start}`
      if (cache.current.key !== key) cache.current = { key, map: new Map() }
      let p = cache.current.map.get(id)
      if (!p) {
        p = getProgrammes(id, win.start, win.end).then((l) => l.sort((a, b) => a.start - b.start))
        cache.current.map.set(id, p)
      }
      return p
    },
    [version, win],
  )

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000)
    return () => clearInterval(t)
  }, [])

  const totalW = ((win.end - win.start) / MIN) * PPM
  const nowX = ((now - win.start) / MIN) * PPM

  const scrollToNow = useCallback(
    (smooth: boolean) => {
      const el = scrollRef.current
      if (!el) return
      const x = ((Date.now() - win.start) / MIN) * PPM
      el.scrollTo({ left: Math.max(0, x - 100), behavior: smooth ? 'smooth' : 'auto' })
    },
    [win],
  )
  useEffect(() => scrollToNow(false), [scrollToNow])

  const virt = useVirtualizer({
    count: channels.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW,
    overscan: 4,
    scrollMargin: HEAD,
  })

  // Time scale ticks every 30 minutes.
  const ticks = useMemo(() => {
    const out: { x: number; label: string; hour: boolean }[] = []
    for (let t = win.start; t < win.end; t += 30 * MIN) {
      const d = new Date(t)
      out.push({
        x: ((t - win.start) / MIN) * PPM,
        label: (d.getHours() === 0 && d.getMinutes() === 0 ? dayHm : hm).format(t),
        hour: d.getMinutes() === 0,
      })
    }
    return out
  }, [win])

  const onPlay = useCallback(
    (c: Channel) => {
      play(c)
      setSelected(null)
    },
    [play],
  )

  // --- keyboard navigation -------------------------------------------------
  // Arrows move a cursor (row + time), Enter tunes / opens details, Esc closes details.
  const cursorRef = useRef(cursor)
  cursorRef.current = cursor
  const selectedRef = useRef(selected)
  selectedRef.current = selected

  useEffect(() => {
    const ensureVisibleX = (t: number) => {
      const el = scrollRef.current
      if (!el) return
      const x = ((t - win.start) / MIN) * PPM // content x of the cursor inside the time area
      const viewL = el.scrollLeft
      const viewR = el.scrollLeft + el.clientWidth - LEFT
      if (x < viewL + 20) el.scrollTo({ left: Math.max(0, x - 40) })
      else if (x > viewR - 120) el.scrollTo({ left: x - (el.clientWidth - LEFT) + 200 })
    }

    const onKey = async (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const key = e.key
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'Escape', 'Home'].includes(key)) return
      if (key === 'Escape') {
        if (selectedRef.current) setSelected(null)
        return
      }
      if (key === 'Enter' && t.tagName === 'BUTTON') return // let focused buttons keep native behaviour
      e.preventDefault()

      const { row, t: ct } = cursorRef.current
      if (key === 'Home') {
        setCursor({ row, t: Date.now() })
        scrollToNow(true)
        return
      }
      if (key === 'ArrowUp' || key === 'ArrowDown') {
        const next = Math.min(channels.length - 1, Math.max(0, row + (key === 'ArrowDown' ? 1 : -1)))
        setCursor({ row: next, t: ct })
        virt.scrollToIndex(next, { align: 'auto' })
        return
      }
      const ch = channels[row]
      if (!ch) return
      const progs = await load(ch.id)
      const cur = progs.find((p) => p.start <= ct && ct < p.stop)
      if (key === 'Enter') {
        if (!cur) return onPlay(ch)
        if (cur.start <= Date.now() && cur.stop > Date.now()) onPlay(ch)
        else setSelected({ channel: ch, prog: cur })
        return
      }
      // ArrowLeft / ArrowRight: previous / next programme of this channel
      let target: Programme | undefined
      if (key === 'ArrowRight') target = progs.find((p) => p.start >= (cur?.stop ?? ct) && p.start > ct)
      else target = [...progs].reverse().find((p) => p.stop <= (cur?.start ?? ct) && p.start < ct)
      if (target) {
        const nt = target.start + 1
        setCursor({ row, t: nt })
        ensureVisibleX(Math.max(target.start, win.start))
      }
    }
    const handler = (e: KeyboardEvent) => void onKey(e)
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [channels, load, onPlay, scrollToNow, virt, win])

  if (!channels.length) {
    return <p className="p-4 text-sm text-zinc-500">No hay canales para mostrar.</p>
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="flex items-center border-b border-line bg-panel">
        <div className="min-w-0 flex-1">
          <ChannelFilters compact />
        </div>
        <button
          onClick={() => scrollToNow(true)}
          className="btn mr-2.5 shrink-0"
        >
          <span className="h-2 w-2 rounded-full bg-live" />
          Ahora
        </button>
      </div>

      <div ref={scrollRef} className="relative flex-1 min-h-0 overflow-auto">
        <div className="relative" style={{ width: LEFT + totalW, height: HEAD + virt.getTotalSize() }}>
          {/* time header (sticky top) */}
          <div
            className="sticky top-0 z-30 flex border-b border-line bg-panel"
            style={{ height: HEAD, width: LEFT + totalW }}
          >
            <div
              className="sticky left-0 z-40 grid items-center border-r border-line bg-panel px-3 text-xs font-medium uppercase tracking-wider text-zinc-500"
              style={{ width: LEFT }}
            >
              Canal
            </div>
            <div className="relative" style={{ width: totalW }}>
              {ticks.map((t) => (
                <div
                  key={t.x}
                  className={`absolute top-0 bottom-0 border-l pl-1 text-xs grid items-center ${t.hour ? 'border-[#3a4256] text-zinc-300' : 'border-line text-zinc-500'}`}
                  style={{ left: t.x }}
                >
                  {t.label}
                </div>
              ))}
            </div>
          </div>

          {/* rows */}
          <div className="relative" style={{ height: virt.getTotalSize() }}>
            {virt.getVirtualItems().map((v) => {
              const c = channels[v.index]
              return (
                <Row
                  key={c.id}
                  channel={c}
                  top={v.start - HEAD}
                  winStart={win.start}
                  winEnd={win.end}
                  now={now}
                  active={current?.id === c.id}
                  cursorT={cursor.row === v.index ? cursor.t : null}
                  load={load}
                  onPlay={onPlay}
                  onSelect={setSelected}
                />
              )
            })}
          </div>

          {/* "now" line */}
          {nowX >= 0 && nowX <= totalW && (
            <div
              className="pointer-events-none absolute bottom-0 top-0 z-10 w-px bg-live"
              style={{ left: LEFT + nowX }}
            />
          )}
        </div>
      </div>

      {selected && (
        <div className="flex gap-4 border-t border-line bg-panel p-4 text-sm">
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{selected.prog.title || 'Sin título'}</div>
            <div className="mb-1.5 text-xs text-zinc-500">
              {selected.channel.name} · {dayHm.format(selected.prog.start)} – {hm.format(selected.prog.stop)}
              {selected.prog.stop <= now ? ' · Finalizado' : selected.prog.start > now ? ' · Próximamente' : ' · En emisión'}
            </div>
            <p className="max-h-24 overflow-auto text-zinc-400">
              {selected.prog.desc || 'Sin sinopsis disponible.'}
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-2">
            <button onClick={() => onPlay(selected.channel)} className="btn btn-primary">
              Ver canal
            </button>
            <button onClick={() => setSelected(null)} className="btn">
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
