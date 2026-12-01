import { useCallback, useEffect, useState } from 'react'
import { ChannelList } from './components/ChannelList'
import { EpgGrid } from './components/EpgGrid'
import { IconGrid, IconList, IconSliders, IconTv } from './components/icons'
import { NowNext } from './components/NowNext'
import { SourcesDialog } from './components/SourcesDialog'
import { VideoPlayer } from './components/VideoPlayer'
import { useSources } from './lib/useSources'
import { splitGroups, useFilteredChannels, useStore } from './store'

type View = 'list' | 'guide'

export default function App() {
  const channels = useStore((s) => s.channels)
  const current = useStore((s) => s.current)
  const play = useStore((s) => s.play)
  const visible = useFilteredChannels()
  const sources = useSources()

  const [muted, setMuted] = useState(false)
  const [view, setView] = useState<View>('list')
  const [sourcesOpen, setSourcesOpen] = useState(false)

  // First run: nothing saved yet -> open the sources dialog right away.
  const { hydrated } = sources
  useEffect(() => {
    if (hydrated && useStore.getState().channels.length === 0) setSourcesOpen(true)
  }, [hydrated])

  /** Tune the channel `delta` positions away in the filtered list (wraps around). */
  const zap = useCallback(
    (delta: number) => {
      if (!visible.length) return
      const i = visible.findIndex((c) => c.id === current?.id)
      const base = i === -1 ? (delta > 0 ? -1 : 0) : i
      play(visible[(((base + delta) % visible.length) + visible.length) % visible.length])
    },
    [visible, current, play],
  )

  // Global keys: M = mute, F = fullscreen, PageUp/PageDown = previous/next channel.
  // (Arrows / Enter / Esc are handled by the guide grid.)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(t.tagName)) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'm') setMuted((m) => !m)
      else if (k === 'f') {
        if (document.fullscreenElement) void document.exitFullscreen()
        else void document.querySelector('video')?.parentElement?.requestFullscreen()
      } else if (e.key === 'PageDown') {
        e.preventDefault()
        zap(1)
      } else if (e.key === 'PageUp') {
        e.preventDefault()
        zap(-1)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zap])

  const guide = view === 'guide'

  return (
    <div className="flex h-full flex-col bg-app">
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line bg-panel px-4">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-accent text-white">
            <IconTv className="h-[18px] w-[18px]" />
          </span>
          <h1 className="hidden text-[15px] font-semibold tracking-tight sm:block">TVStreaming</h1>
        </div>

        <nav className="ml-2 flex rounded-lg border border-line bg-app p-0.5 text-sm" aria-label="Vista">
          {(
            [
              ['list', 'Canales', IconList],
              ['guide', 'Guía', IconGrid],
            ] as const
          ).map(([v, label, Icon]) => (
            <button
              key={v}
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`flex h-8 items-center gap-1.5 rounded-md px-3 font-medium transition-colors ${
                view === v ? 'bg-raised text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </nav>

        <span className="flex-1" />

        {sources.epgStatus && (
          <span className="hidden max-w-64 truncate text-xs text-zinc-500 lg:block" title={sources.epgStatus}>
            Guía: {sources.epgStatus}
          </span>
        )}
        <button onClick={() => setSourcesOpen(true)} className="btn">
          <IconSliders className="h-4 w-4" />
          <span className="hidden sm:inline">Fuentes</span>
        </button>
      </header>

      <main className={`min-h-0 flex-1 ${guide ? 'flex flex-col' : 'grid grid-cols-1 md:grid-cols-[22rem_1fr]'}`}>
        <aside className={`order-2 min-h-0 border-r border-line bg-panel md:order-1 ${guide ? 'hidden' : ''}`}>
          {channels.length ? (
            <ChannelList />
          ) : (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-raised text-zinc-400">
                <IconList className="h-6 w-6" />
              </span>
              <p className="text-sm text-zinc-400">Todavía no hay canales.</p>
              <button onClick={() => setSourcesOpen(true)} className="btn btn-primary">
                Cargar lista
              </button>
            </div>
          )}
        </aside>

        {/* The player stays mounted when switching views so the stream is not restarted. */}
        <section
          className={
            guide
              ? 'flex items-start gap-4 border-b border-line p-3'
              : 'order-1 flex min-w-0 flex-col gap-4 overflow-y-auto p-4 md:order-2 md:p-6'
          }
        >
          <div className={guide ? 'w-72 max-w-[42%] shrink-0' : 'w-full max-w-5xl'}>
            <VideoPlayer src={current?.url ?? null} muted={muted} onMutedChange={setMuted} onNext={() => zap(1)} />
          </div>

          {current && (
            <div
              className={`min-w-0 ${guide ? 'flex-1' : 'w-full max-w-5xl rounded-xl border border-line bg-panel'}`}
            >
              <div className={guide ? 'pb-1' : 'p-4 pb-3'}>
                <h2 className={`truncate font-semibold tracking-tight ${guide ? 'text-base' : 'text-xl'}`}>
                  {current.name}
                </h2>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {splitGroups(current.group)
                    .slice(0, 3)
                    .map((g) => (
                      <span key={g} className="rounded-full bg-raised px-2 py-0.5 text-[11px] text-zinc-400">
                        {g}
                      </span>
                    ))}
                </div>
              </div>
              <NowNext channelId={current.id} refreshKey={sources.epgVersion} compact={guide} />
            </div>
          )}
        </section>

        {guide && <EpgGrid version={sources.epgVersion} />}
      </main>

      <SourcesDialog open={sourcesOpen} onClose={() => setSourcesOpen(false)} s={sources} />
    </div>
  )
}
