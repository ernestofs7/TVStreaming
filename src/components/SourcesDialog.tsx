import { useEffect, useRef, type ReactNode } from 'react'
import type { Sources } from '../lib/useSources'
import { useStore } from '../store'
import { IconAlert, IconCheck, IconClose, IconLink, IconUpload } from './icons'

interface Props {
  open: boolean
  onClose: () => void
  s: Sources
}

function UrlRow(props: {
  value: string
  onChange: (v: string) => void
  onSubmit: () => void
  placeholder: string
  busy: boolean
  disabled?: boolean
  accept: string
  onFile: (f: File) => void
  submitLabel: string
}) {
  const fileRef = useRef<HTMLInputElement>(null)
  return (
    <div className="space-y-2">
      <div className="relative">
        <IconLink className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
        <input
          value={props.value}
          onChange={(e) => props.onChange(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && props.onSubmit()}
          placeholder={props.placeholder}
          disabled={props.disabled}
          spellCheck={false}
          className="field pl-9 disabled:opacity-50"
        />
      </div>
      <div className="flex gap-2">
        <button
          onClick={props.onSubmit}
          disabled={props.busy || props.disabled || !props.value.trim()}
          className="btn btn-primary flex-1"
        >
          {props.busy ? 'Procesando…' : props.submitLabel}
        </button>
        <button onClick={() => fileRef.current?.click()} disabled={props.busy || props.disabled} className="btn">
          <IconUpload className="h-4 w-4" /> Subir archivo
        </button>
        <input
          ref={fileRef}
          type="file"
          accept={props.accept}
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) props.onFile(f)
            e.target.value = ''
          }}
        />
      </div>
    </div>
  )
}

function Section(props: { step: number; title: string; hint: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-xl border border-line bg-app/60 p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-accent/15 text-xs font-semibold text-accent">
          {props.step}
        </span>
        <div>
          <h3 className="text-sm font-semibold">{props.title}</h3>
          <p className="text-xs text-zinc-500">{props.hint}</p>
        </div>
      </div>
      {props.children}
    </section>
  )
}

function Notice({ kind, children }: { kind: 'ok' | 'error' | 'info'; children: ReactNode }) {
  const cls =
    kind === 'ok'
      ? 'text-emerald-400'
      : kind === 'error'
        ? 'border border-red-500/30 bg-red-500/10 text-red-300 rounded-lg p-2.5'
        : 'text-zinc-400'
  return (
    <p className={`flex items-start gap-2 text-xs ${cls}`}>
      {kind === 'ok' && <IconCheck className="mt-px h-3.5 w-3.5 shrink-0" />}
      {kind === 'error' && <IconAlert className="mt-px h-3.5 w-3.5 shrink-0" />}
      <span className="min-w-0 break-words">{children}</span>
    </p>
  )
}

export function SourcesDialog({ open, onClose, s }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const channelCount = useStore((st) => st.channels.length)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()} // click on the backdrop
      className="m-auto w-[min(94vw,34rem)] rounded-2xl border border-line bg-panel p-0 text-zinc-100 shadow-2xl backdrop:bg-black/70 backdrop:backdrop-blur-sm"
    >
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <div>
          <h2 className="text-base font-semibold">Fuentes</h2>
          <p className="text-xs text-zinc-500">Tu lista de canales y la guía de programación.</p>
        </div>
        <button onClick={onClose} className="btn btn-icon border-transparent bg-transparent" aria-label="Cerrar">
          <IconClose className="h-5 w-5" />
        </button>
      </div>

      <div className="max-h-[70vh] space-y-4 overflow-y-auto p-5">
        <Section step={1} title="Lista de canales (M3U)" hint="URL de una lista .m3u / .m3u8, o un archivo de tu equipo.">
          <UrlRow
            value={s.url}
            onChange={s.setUrl}
            onSubmit={() => void s.loadFromUrl()}
            placeholder="https://…/lista.m3u"
            busy={s.busy}
            accept=".m3u,.m3u8,text/plain,audio/x-mpegurl,application/vnd.apple.mpegurl"
            onFile={(f) => void s.loadFromFile(f)}
            submitLabel="Cargar lista"
          />
          {s.error ? (
            <Notice kind="error">{s.error}</Notice>
          ) : channelCount > 0 ? (
            <Notice kind="ok">{channelCount.toLocaleString('es-AR')} canales cargados</Notice>
          ) : (
            <Notice kind="info">Todavía no cargaste ninguna lista.</Notice>
          )}
        </Section>

        <Section step={2} title="Guía de programación (XMLTV)" hint="Opcional. Archivo .xml o .xml.gz.">
          <UrlRow
            value={s.epgUrl}
            onChange={s.setEpgUrl}
            onSubmit={() => void s.loadEpg(s.epgUrl.trim())}
            placeholder="https://…/guia.xml.gz"
            busy={s.epgBusy}
            disabled={channelCount === 0}
            accept=".xml,.gz,.xmltv,text/xml,application/gzip"
            onFile={(f) => void s.loadEpg(f)}
            submitLabel="Cargar guía"
          />
          {s.epgError ? (
            <Notice kind="error">{s.epgError}</Notice>
          ) : s.epgStatus ? (
            <Notice kind={s.epgBusy ? 'info' : 'ok'}>{s.epgStatus}</Notice>
          ) : (
            <Notice kind="info">
              {channelCount === 0 ? 'Cargá primero la lista de canales.' : 'Sin guía cargada.'}
            </Notice>
          )}
        </Section>

        <p className="text-[11px] leading-relaxed text-zinc-600">
          La app no incluye contenido: solo reproduce las listas que cargues vos. Si una URL falla por CORS, descargá el
          archivo y subilo desde tu equipo.
        </p>
      </div>
    </dialog>
  )
}
