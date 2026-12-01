import { useCallback, useEffect, useRef, useState } from 'react'
import { ChannelList } from './components/ChannelList'
import { VideoPlayer } from './components/VideoPlayer'
import { EpgGrid } from './components/EpgGrid'
import { NowNext } from './components/NowNext'
import { clearProgrammes, getEpgMeta, loadChannels, saveChannels } from './lib/db'
import { importEpg } from './lib/epg'
import { parseM3U, parseM3UGuideUrls } from './lib/m3u'
import { fetchText } from './lib/net'
import { useFilteredChannels, useStore } from './store'

export default function App() {
  const { channels, current, setChannels } = useStore()
  const [muted, setMuted] = useState(false)
  const [view, setView] = useState<'list' | 'guide'>('list')
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const epgFileRef = useRef<HTMLInputElement>(null)
  const [epgUrl, setEpgUrl] = useState('')
  const [epgBusy, setEpgBusy] = useState(false)
  const [epgStatus, setEpgStatus] = useState('')
  const [epgVersion, setEpgVersion] = useState(0)

  useEffect(() => {
    void loadChannels().then((saved) => {
      if (saved) {
        setChannels(saved.channels)
        setUrl(saved.source.startsWith('http') ? saved.source : '')
      }
    })
    void getEpgMeta().then((m) => {
      if (m) {
        setEpgUrl(m.source.startsWith('http') ? m.source : '')
        setEpgStatus(`Guía: ${m.matched} canales, ${m.kept} programas`)
        setEpgVersion((v) => v + 1)
      }
    })
  }, [setChannels])

  const ingest = async (text: string, source: string) => {
    const parsed = parseM3U(text)
    if (!parsed.length) throw new Error('La lista no contiene canales válidos')
    setChannels(parsed)
    await saveChannels(parsed, source)
    // prefill the guide URL if the playlist advertises one (the user still clicks "Cargar guía")
    const advertised = parseM3UGuideUrls(text)[0]
    if (advertised) setEpgUrl(advertised)
    // channel ids changed: the stored guide no longer applies
    await clearProgrammes()
    setEpgStatus('')
    setEpgVersion((v) => v + 1)
  }

  const loadEpg = async (source: string | File) => {
    if (!channels.length) return setError('Cargá primero la lista de canales')
    setEpgBusy(true)
    setError('')
    setEpgStatus('Procesando guía…')
    try {
      const r = await importEpg(source, channels, (m, k) =>
        setEpgStatus(`Procesando guía… ${m} canales, ${k} programas`),
      )
      setEpgStatus(
        r.matched
          ? `Guía: ${r.matched} canales, ${r.kept} programas`
          : 'La guía no coincide con ningún canal (revisá los tvg-id)',
      )
      setEpgVersion((v) => v + 1)
    } catch (e) {
      setEpgStatus('')
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setEpgBusy(false)
    }
  }

  const loadFromUrl = async () => {
    if (!url.trim()) return
    setBusy(true)
    setError('')
    try {
      await ingest(await fetchText(url.trim()), url.trim())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const loadFromFile = async (file: File) => {
    setBusy(true)
    setError('')
    try {
      await ingest(await file.text(), file.name)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const visible = useFilteredChannels()
  const play = useStore((s) => s.play)

  /** Tune the channel `delta` positions away in the filtered list (wraps around). */
  const zap = useCallback(
    (delta: number) => {
      if (!visible.length) return
      const i = visible.findIndex((c) => c.id === current?.id)
      const next = visible[(((i === -1 ? (delta > 0 ? -1 : 0) : i) + delta) % visible.length + visible.length) % visible.length]
      play(next)
    },
    [visible, current, play],
  )

  // Global keys: M = mute, F = fullscreen, PageUp/PageDown = previous/next channel.
  // (Arrows / Enter / Esc are handled by the guide grid.)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA') return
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

  return (
    <div className="h-full flex flex-col">
      <header className="flex flex-wrap items-center gap-2 p-2 border-b border-zinc-800">
        <h1 className="font-semibold mr-2">TVStreaming</h1>
        <div className="flex rounded overflow-hidden text-sm">
          {(['list', 'guide'] as const).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`px-3 py-1.5 ${view === v ? 'bg-sky-600' : 'bg-zinc-800'}`}
            >
              {v === 'list' ? 'Canales' : 'Guía'}
            </button>
          ))}
        </div>
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && void loadFromUrl()}
          placeholder="URL de tu lista M3U"
          className="flex-1 min-w-48 rounded bg-zinc-900 px-2 py-1.5 text-sm outline-none focus:ring-1 ring-sky-500"
        />
        <button
          onClick={() => void loadFromUrl()}
          disabled={busy}
          className="px-3 py-1.5 rounded bg-sky-600 text-sm disabled:opacity-50"
        >
          {busy ? 'Cargando…' : 'Cargar'}
        </button>
        <button onClick={() => fileRef.current?.click()} className="px-3 py-1.5 rounded bg-zinc-800 text-sm">
          Subir archivo
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".m3u,.m3u8,text/plain,audio/x-mpegurl,application/vnd.apple.mpegurl"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void loadFromFile(f)
            e.target.value = ''
          }}
        />
        <div className="w-full flex flex-wrap items-center gap-2">
          <input
            value={epgUrl}
            onChange={(e) => setEpgUrl(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && epgUrl.trim() && void loadEpg(epgUrl.trim())}
            placeholder="URL de la guía XMLTV (.xml o .xml.gz)"
            className="flex-1 min-w-48 rounded bg-zinc-900 px-2 py-1.5 text-sm outline-none focus:ring-1 ring-sky-500"
          />
          <button
            onClick={() => epgUrl.trim() && void loadEpg(epgUrl.trim())}
            disabled={epgBusy || !channels.length}
            className="px-3 py-1.5 rounded bg-sky-600 text-sm disabled:opacity-50"
          >
            Cargar guía
          </button>
          <button
            onClick={() => epgFileRef.current?.click()}
            disabled={epgBusy || !channels.length}
            className="px-3 py-1.5 rounded bg-zinc-800 text-sm disabled:opacity-50"
          >
            Subir guía
          </button>
          <input
            ref={epgFileRef}
            type="file"
            accept=".xml,.gz,.xmltv,text/xml,application/gzip"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void loadEpg(f)
              e.target.value = ''
            }}
          />
          {epgStatus && <span className="text-xs text-zinc-400">{epgStatus}</span>}
        </div>
        {error && <div className="w-full text-sm text-red-400">{error}</div>}
      </header>

      <main
        className={`flex-1 min-h-0 ${view === 'list' ? 'grid grid-cols-1 md:grid-cols-[22rem_1fr]' : 'flex flex-col'}`}
      >
        <aside className={`min-h-0 border-r border-zinc-800 order-2 md:order-1 ${view === 'guide' ? 'hidden' : ''}`}>
          {channels.length ? (
            <ChannelList />
          ) : (
            <p className="p-4 text-sm text-zinc-500">
              Cargá una lista M3U propia (URL o archivo) para ver tus canales. La app no incluye contenido.
            </p>
          )}
        </aside>
        {/* The player stays mounted when switching views so the stream is not restarted. */}
        <section
          className={
            view === 'guide'
              ? 'flex gap-3 p-2 items-start border-b border-zinc-800'
              : 'min-w-0 order-1 md:order-2 flex flex-col'
          }
        >
          <div className={view === 'guide' ? 'w-80 max-w-[45%] shrink-0' : 'w-full'}>
            <VideoPlayer src={current?.url ?? null} muted={muted} onMutedChange={setMuted} onNext={() => zap(1)} />
          </div>
          {current && (
            <div className="flex-1 min-w-0">
              <div className={view === 'guide' ? 'pb-1 text-base font-medium' : 'p-3 text-lg'}>{current.name}</div>
              <NowNext channelId={current.id} refreshKey={epgVersion} />
            </div>
          )}
        </section>
        {view === 'guide' && <EpgGrid version={epgVersion} />}
      </main>
    </div>
  )
}
