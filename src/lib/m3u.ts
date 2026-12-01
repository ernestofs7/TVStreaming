export interface Channel {
  id: string
  /** tvg-id, used to match the XMLTV guide */
  tvgId: string
  name: string
  logo: string
  group: string
  chno: string
  url: string
}

/** Index of the first comma that is not inside double quotes, or -1. */
function firstUnquotedComma(s: string): number {
  let inQuotes = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '"') inQuotes = !inQuotes
    else if (c === ',' && !inQuotes) return i
  }
  return -1
}

function parseAttrs(s: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  const re = /([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s",]+))/g
  let m: RegExpExecArray | null
  while ((m = re.exec(s))) {
    attrs[m[1].toLowerCase()] = (m[2] ?? m[3] ?? m[4] ?? '').trim()
  }
  return attrs
}

/** Guide URLs advertised in the #EXTM3U header (x-tvg-url / url-tvg), if any. */
export function parseM3UGuideUrls(text: string): string[] {
  const header = text.replace(/^﻿/, '').split(/\r?\n/, 1)[0] ?? ''
  if (!header.startsWith('#EXTM3U')) return []
  const a = parseAttrs(header)
  return (a['x-tvg-url'] || a['url-tvg'] || '')
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean)
}

/**
 * Parses an M3U/M3U8 playlist. Tolerant of inconsistent quoting, #EXTGRP,
 * #EXTVLCOPT (ignored) and duplicate URLs (deduplicated, first one wins).
 */
export function parseM3U(text: string): Channel[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/)
  const channels: Channel[] = []
  const seen = new Set<string>()

  let pending: { attrs: Record<string, string>; name: string } | null = null
  let extGroup = ''

  for (const raw of lines) {
    const line = raw.trim()
    if (!line) continue

    if (line.startsWith('#EXTINF:')) {
      const body = line.slice('#EXTINF:'.length)
      const comma = firstUnquotedComma(body)
      const head = comma === -1 ? body : body.slice(0, comma)
      const name = comma === -1 ? '' : body.slice(comma + 1).trim()
      pending = { attrs: parseAttrs(head), name }
    } else if (line.startsWith('#EXTGRP:')) {
      extGroup = line.slice('#EXTGRP:'.length).trim()
    } else if (line.startsWith('#')) {
      continue // #EXTM3U, #EXTVLCOPT, comments...
    } else if (pending) {
      if (!seen.has(line)) {
        seen.add(line)
        const a = pending.attrs
        const name = pending.name || a['tvg-name'] || `Canal ${channels.length + 1}`
        channels.push({
          id: String(channels.length),
          tvgId: a['tvg-id'] ?? '',
          name,
          logo: a['tvg-logo'] ?? '',
          group: a['group-title'] || extGroup || 'Sin categoría',
          chno: a['tvg-chno'] ?? '',
          url: line,
        })
      }
      pending = null
      extGroup = ''
    }
  }
  return channels
}
