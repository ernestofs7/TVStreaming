import { useCallback, useEffect, useState } from 'react'
import { useStore } from '../store'
import { clearProgrammes, getEpgMeta, loadChannels, saveChannels } from './db'
import { importEpg } from './epg'
import { parseM3U, parseM3UGuideUrls } from './m3u'
import { fetchText } from './net'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** State and actions for loading the channel list and the XMLTV guide. */
export function useSources() {
  const channels = useStore((s) => s.channels)
  const setChannels = useStore((s) => s.setChannels)

  const [hydrated, setHydrated] = useState(false)
  const [url, setUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [epgUrl, setEpgUrl] = useState('')
  const [epgBusy, setEpgBusy] = useState(false)
  const [epgStatus, setEpgStatus] = useState('')
  const [epgError, setEpgError] = useState('')
  /** bumped whenever guide data changes so views re-query IndexedDB */
  const [epgVersion, setEpgVersion] = useState(0)

  useEffect(() => {
    void Promise.all([loadChannels(), getEpgMeta()]).then(([saved, meta]) => {
      if (saved) {
        setChannels(saved.channels)
        setUrl(saved.source.startsWith('http') ? saved.source : '')
      }
      if (meta) {
        setEpgUrl(meta.source.startsWith('http') ? meta.source : '')
        setEpgStatus(`${meta.matched} canales con guía · ${meta.kept} programas`)
        setEpgVersion((v) => v + 1)
      }
      setHydrated(true)
    })
  }, [setChannels])

  const ingest = useCallback(
    async (text: string, source: string) => {
      const parsed = parseM3U(text)
      if (!parsed.length) throw new Error('La lista no contiene canales válidos')
      setChannels(parsed)
      await saveChannels(parsed, source)
      // prefill the guide URL if the playlist advertises one (the user still presses "Cargar")
      const advertised = parseM3UGuideUrls(text)[0]
      if (advertised) setEpgUrl(advertised)
      // channel ids changed: the stored guide no longer applies
      await clearProgrammes()
      setEpgStatus('')
      setEpgVersion((v) => v + 1)
    },
    [setChannels],
  )

  const loadFromUrl = useCallback(async () => {
    if (!url.trim()) return
    setBusy(true)
    setError('')
    try {
      await ingest(await fetchText(url.trim()), url.trim())
    } catch (e) {
      setError(msg(e))
    } finally {
      setBusy(false)
    }
  }, [url, ingest])

  const loadFromFile = useCallback(
    async (file: File) => {
      setBusy(true)
      setError('')
      try {
        await ingest(await file.text(), file.name)
      } catch (e) {
        setError(msg(e))
      } finally {
        setBusy(false)
      }
    },
    [ingest],
  )

  const loadEpg = useCallback(
    async (source: string | File) => {
      if (!channels.length) return setEpgError('Cargá primero la lista de canales')
      setEpgBusy(true)
      setEpgError('')
      setEpgStatus('Procesando guía…')
      try {
        const r = await importEpg(source, channels, (m, k) =>
          setEpgStatus(`Procesando… ${m} canales · ${k} programas`),
        )
        setEpgStatus(
          r.matched
            ? `${r.matched} canales con guía · ${r.kept} programas`
            : 'La guía no coincide con ningún canal (revisá los tvg-id)',
        )
        setEpgVersion((v) => v + 1)
      } catch (e) {
        setEpgStatus('')
        setEpgError(msg(e))
      } finally {
        setEpgBusy(false)
      }
    },
    [channels],
  )

  return {
    hydrated,
    url, setUrl, busy, error, loadFromUrl, loadFromFile,
    epgUrl, setEpgUrl, epgBusy, epgStatus, epgError, loadEpg, epgVersion,
  }
}

export type Sources = ReturnType<typeof useSources>
