import { useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'
import type Mpegts from 'mpegts.js'
import { detectKind } from '../lib/streamType'

type Status = 'idle' | 'loading' | 'live' | 'error'

const MAX_RETRIES = 5

interface Props {
  src: string | null
  muted: boolean
  onMutedChange: (m: boolean) => void
  /** zap to the next channel (offered when a stream fails) */
  onNext?: () => void
}

export function VideoPlayer({ src, muted, onMutedChange, onNext }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<Status>('idle')
  const [message, setMessage] = useState('')
  const [paused, setPaused] = useState(false)
  const [volume, setVolume] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (!src) {
      setStatus('idle')
      return
    }

    let disposed = false
    let retries = 0
    let retryTimer: ReturnType<typeof setTimeout> | undefined
    let hls: Hls | null = null
    let ts: Mpegts.Player | null = null

    const teardown = () => {
      hls?.destroy()
      hls = null
      if (ts) {
        try {
          ts.pause()
          ts.unload()
          ts.detachMediaElement()
          ts.destroy()
        } catch {
          /* already gone */
        }
        ts = null
      }
      video.removeAttribute('src')
      video.load()
    }

    const fail = (msg: string) => {
      if (disposed) return
      setStatus('error')
      setMessage(msg)
    }

    const scheduleRetry = (reason: string, start: () => void) => {
      if (disposed) return
      if (retries >= MAX_RETRIES) return fail(`No se pudo conectar (${reason})`)
      retries++
      setStatus('loading')
      setMessage(`Reintentando (${retries}/${MAX_RETRIES})…`)
      retryTimer = setTimeout(start, Math.min(1000 * 2 ** retries, 15000))
    }

    const startMpegts = async () => {
      // mpegts.js is only needed for raw TS streams: load it on demand to keep the main bundle small
      const { default: mpegts } = await import('mpegts.js')
      if (disposed) return
      if (!mpegts.isSupported()) return fail('Este navegador no soporta MPEG-TS')
      teardown()
      const player = mpegts.createPlayer({ type: 'mpegts', isLive: true, url: src })
      ts = player
      player.attachMediaElement(video)
      player.on(mpegts.Events.ERROR, (type: string) => {
        teardown()
        scheduleRetry(type, () => void startMpegts())
      })
      player.load()
      void player.play()?.catch(() => {})
    }

    const startHls = (allowFallback: boolean) => {
      teardown()
      if (Hls.isSupported()) {
        const h = new Hls({ lowLatencyMode: false })
        hls = h
        h.on(Hls.Events.ERROR, (_e, data) => {
          if (!data.fatal) return
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            h.recoverMediaError()
          } else if (allowFallback && data.details === Hls.ErrorDetails.MANIFEST_PARSING_ERROR) {
            void startMpegts() // not an HLS manifest: probably raw MPEG-TS
          } else if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            scheduleRetry(data.details, () => {
              if (!disposed) h.startLoad()
            })
          } else {
            fail(`Error de reproducción (${data.details})`)
          }
        })
        h.on(Hls.Events.MANIFEST_PARSED, () => {
          retries = 0
          void video.play().catch(() => {})
        })
        h.loadSource(src)
        h.attachMedia(video)
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = src // Safari / iOS native HLS
        void video.play().catch(() => {})
      } else {
        fail('Este navegador no soporta HLS')
      }
    }

    const onWaiting = () => setStatus('loading')
    const onPlaying = () => {
      setStatus('live')
      setMessage('')
      retries = 0
    }
    const onPlay = () => setPaused(false)
    const onPause = () => setPaused(true)
    video.addEventListener('waiting', onWaiting)
    video.addEventListener('playing', onPlaying)
    video.addEventListener('play', onPlay)
    video.addEventListener('pause', onPause)

    setStatus('loading')
    setMessage('')
    const kind = detectKind(src)
    if (kind === 'mpegts') void startMpegts()
    else startHls(kind === 'unknown')

    return () => {
      disposed = true
      clearTimeout(retryTimer)
      video.removeEventListener('waiting', onWaiting)
      video.removeEventListener('playing', onPlaying)
      video.removeEventListener('play', onPlay)
      video.removeEventListener('pause', onPause)
      teardown()
    }
  }, [src, reloadKey])

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted
  }, [muted])

  const togglePlay = () => {
    const v = videoRef.current
    if (!v) return
    if (v.paused) void v.play().catch(() => {})
    else v.pause()
  }

  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void containerRef.current?.requestFullscreen()
  }

  const badge =
    status === 'live'
      ? { text: 'En vivo', cls: 'bg-red-600' }
      : status === 'loading'
        ? { text: message || 'Cargando…', cls: 'bg-amber-600' }
        : status === 'error'
          ? { text: 'Error de conexión', cls: 'bg-zinc-700' }
          : { text: 'Elegí un canal', cls: 'bg-zinc-700' }

  return (
    <div ref={containerRef} className="relative bg-black aspect-video w-full group">
      <video ref={videoRef} className="w-full h-full" playsInline onClick={togglePlay} />
      <span className={`absolute top-2 left-2 text-xs px-2 py-1 rounded ${badge.cls}`}>{badge.text}</span>

      {status === 'error' && (
        <div className="absolute inset-0 grid place-items-center bg-black/70 p-3 text-center">
          <div className="space-y-2">
            <p className="text-sm">{message || 'No se pudo reproducir este canal'}</p>
            <p className="text-xs text-zinc-400">Muchos canales de listas públicas están caídos o bloqueados por región.</p>
            <div className="flex justify-center gap-2">
              <button onClick={() => setReloadKey((k) => k + 1)} className="px-3 py-1.5 rounded bg-sky-600 text-xs">
                Reintentar
              </button>
              {onNext && (
                <button onClick={onNext} className="px-3 py-1.5 rounded bg-zinc-700 text-xs">
                  Siguiente canal
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="absolute bottom-0 inset-x-0 flex items-center gap-3 p-2 bg-gradient-to-t from-black/80 to-transparent opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        <button onClick={togglePlay} aria-label={paused ? 'Reproducir' : 'Pausar'}>
          {paused ? '▶' : '⏸'}
        </button>
        <button onClick={() => onMutedChange(!muted)} aria-label="Silenciar (M)">
          {muted || volume === 0 ? '🔇' : '🔊'}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={muted ? 0 : volume}
          aria-label="Volumen"
          onChange={(e) => {
            const v = Number(e.target.value)
            setVolume(v)
            if (videoRef.current) videoRef.current.volume = v
            onMutedChange(v === 0)
          }}
          className="w-24"
        />
        <span className="flex-1" />
        <button onClick={toggleFullscreen} aria-label="Pantalla completa (F)">
          ⛶
        </button>
      </div>
    </div>
  )
}
