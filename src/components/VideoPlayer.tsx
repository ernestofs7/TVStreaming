import { useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'
import type Mpegts from 'mpegts.js'
import { detectKind } from '../lib/streamType'
import { IconFullscreen, IconMute, IconPause, IconPlay, IconSkip, IconTv, IconVolume } from './icons'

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
      setMessage(`Reintentando (${retries}/${MAX_RETRIES})`)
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

  const pill =
    status === 'live'
      ? { text: 'En vivo', dot: 'bg-live animate-pulse' }
      : status === 'loading'
        ? { text: message || 'Cargando', dot: 'bg-amber-400 animate-pulse' }
        : status === 'error'
          ? { text: 'Sin señal', dot: 'bg-zinc-500' }
          : null

  const iconBtn = 'grid h-9 w-9 place-items-center rounded-full transition-colors hover:bg-white/15'

  return (
    <div
      ref={containerRef}
      className="group relative aspect-video w-full overflow-hidden rounded-xl bg-black shadow-lg ring-1 ring-line"
    >
      <video ref={videoRef} className="h-full w-full" playsInline onClick={togglePlay} />

      {status === 'idle' && (
        <div className="absolute inset-0 grid place-items-center">
          <div className="flex flex-col items-center gap-2 text-zinc-600">
            <IconTv className="h-10 w-10" />
            <span className="text-sm">Elegí un canal para empezar</span>
          </div>
        </div>
      )}

      {pill && (
        <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-white backdrop-blur">
          <span className={`h-1.5 w-1.5 rounded-full ${pill.dot}`} />
          {pill.text}
        </span>
      )}

      {status === 'error' && (
        <div className="absolute inset-0 grid place-items-center bg-black/80 p-4 text-center backdrop-blur-sm">
          <div className="max-w-sm space-y-3">
            <p className="text-sm font-medium">{message || 'No se pudo reproducir este canal'}</p>
            <p className="text-xs text-zinc-400">
              Muchos canales de listas públicas están caídos o bloqueados por región.
            </p>
            <div className="flex justify-center gap-2">
              <button onClick={() => setReloadKey((k) => k + 1)} className="btn btn-primary">
                Reintentar
              </button>
              {onNext && (
                <button onClick={onNext} className="btn">
                  Siguiente canal
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <div
        className={`absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/85 to-transparent px-2 pb-2 pt-8 text-white transition-opacity focus-within:opacity-100 group-hover:opacity-100 ${
          paused ? 'opacity-100' : 'opacity-0'
        } ${status === 'idle' ? 'hidden' : ''}`}
      >
        <button onClick={togglePlay} className={iconBtn} aria-label={paused ? 'Reproducir' : 'Pausar'}>
          {paused ? <IconPlay className="h-5 w-5" /> : <IconPause className="h-5 w-5" />}
        </button>
        {onNext && (
          <button onClick={onNext} className={iconBtn} aria-label="Siguiente canal (PageDown)" title="Siguiente canal">
            <IconSkip className="h-5 w-5" />
          </button>
        )}
        <button onClick={() => onMutedChange(!muted)} className={iconBtn} aria-label="Silenciar (M)">
          {muted || volume === 0 ? <IconMute className="h-5 w-5" /> : <IconVolume className="h-5 w-5" />}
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
          className="w-24 accent-accent"
        />
        <span className="flex-1" />
        <button onClick={toggleFullscreen} className={iconBtn} aria-label="Pantalla completa (F)">
          <IconFullscreen className="h-5 w-5" />
        </button>
      </div>
    </div>
  )
}
