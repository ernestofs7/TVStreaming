export interface Programme {
  /** M3U channel id this programme belongs to */
  ch: string
  /** epoch ms */
  start: number
  stop: number
  title: string
  desc: string
}

export interface XmltvChannel {
  id: string
  names: string[]
}

export interface XmltvProgramme {
  channel: string
  start: number
  stop: number
  title: string
  desc: string
}

/** "20261201183000 +0300" -> epoch ms. Missing offset is treated as UTC. */
export function parseXmltvDate(s: string): number {
  const m = /^\s*(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?\s*(?:([+-])(\d{2}):?(\d{2})|Z)?/.exec(s)
  if (!m) return NaN
  const utc = Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0), +(m[6] ?? 0))
  const offset = m[7] ? (m[7] === '-' ? -1 : 1) * (+m[8] * 60 + +m[9]) * 60000 : 0
  return utc - offset
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

export function decodeXml(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_m, c: string) => c.replace(/&/g, '&#38;'))
    .replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (m, hex, dec, name) => {
      if (hex) return String.fromCodePoint(parseInt(hex, 16))
      if (dec) return String.fromCodePoint(parseInt(dec, 10))
      return ENTITIES[name] ?? m
    })
}

const attrRe = new Map<string, RegExp>()
function attr(tag: string, name: string): string {
  let re = attrRe.get(name)
  if (!re) {
    re = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)
    attrRe.set(name, re)
  }
  const m = re.exec(tag)
  return m ? decodeXml(m[1] ?? m[2] ?? '') : ''
}

function inner(block: string, tag: string): string {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(block)
  return m ? decodeXml(m[1]).trim() : ''
}

/** Lowercase, no accents, no quality suffixes (HD/FHD/4K...), alphanumerics only. */
export function normName(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\b(uhd|fhd|hd|sd|4k|hevc|h265)\b/g, '')
    .replace(/[^a-z0-9]/g, '')
}

/**
 * Incremental XMLTV scanner: feed text chunks with push(); it emits <channel>
 * and <programme> blocks as soon as they are complete, keeping only the
 * unfinished tail in memory. Works for files of hundreds of MB.
 */
export class XmltvScanner {
  private buf = ''

  private onChannel: (c: XmltvChannel) => void
  private onProgramme: (p: XmltvProgramme) => void

  constructor(
    onChannel: (c: XmltvChannel) => void,
    onProgramme: (p: XmltvProgramme) => void,
  ) {
    this.onChannel = onChannel
    this.onProgramme = onProgramme
  }

  push(chunk: string): void {
    this.buf += chunk
    const buf = this.buf
    let pos = 0
    // Cache the next occurrence of each tag: re-scanning the whole buffer for a tag
    // that is absent (e.g. "<channel" after the channel list) made this quadratic.
    let iC = buf.indexOf('<channel')
    let iP = buf.indexOf('<programme')
    for (;;) {
      if (iC >= 0 && iC < pos) iC = buf.indexOf('<channel', pos)
      if (iP >= 0 && iP < pos) iP = buf.indexOf('<programme', pos)
      if (iC < 0 && iP < 0) {
        this.buf = buf.slice(Math.max(pos, buf.length - 12))
        return
      }
      const isChannel = iP < 0 || (iC >= 0 && iC < iP)
      const start = isChannel ? iC : iP
      const close = isChannel ? '</channel>' : '</programme>'
      const end = buf.indexOf(close, start)
      if (end < 0) {
        this.buf = buf.slice(start)
        return
      }
      const block = buf.slice(start, end + close.length)
      const openTag = block.slice(0, block.indexOf('>') + 1)
      if (isChannel) {
        const names: string[] = []
        const re = /<display-name(?:\s[^>]*)?>([\s\S]*?)<\/display-name>/g
        let m: RegExpExecArray | null
        while ((m = re.exec(block))) names.push(decodeXml(m[1]).trim())
        this.onChannel({ id: attr(openTag, 'id'), names })
      } else {
        const startMs = parseXmltvDate(attr(openTag, 'start'))
        const stopMs = parseXmltvDate(attr(openTag, 'stop'))
        if (!Number.isNaN(startMs)) {
          this.onProgramme({
            channel: attr(openTag, 'channel'),
            start: startMs,
            // some feeds omit "stop": fall back to 30 min
            stop: Number.isNaN(stopMs) ? startMs + 30 * 60000 : stopMs,
            title: inner(block, 'title'),
            desc: inner(block, 'desc'),
          })
        }
      }
      pos = end + close.length
    }
  }
}

export interface MatchTarget {
  id: string
  tvgId: string
  name: string
}

/** Resolves XMLTV channel ids to M3U channel ids (by tvg-id, then by normalized name). */
export class ChannelMatcher {
  private byTvg = new Map<string, string[]>()
  private byName = new Map<string, string[]>()
  private cache = new Map<string, string[]>()

  constructor(targets: MatchTarget[]) {
    const add = (m: Map<string, string[]>, k: string, id: string) => {
      if (!k) return
      const a = m.get(k)
      if (a) a.push(id)
      else m.set(k, [id])
    }
    for (const t of targets) {
      const tvg = t.tvgId.toLowerCase()
      add(this.byTvg, tvg, t.id)
      // iptv-org style ids carry a quality suffix: "channel.us@SD" -> also index "channel.us"
      const bare = tvg.replace(/@[^@]*$/, '')
      if (bare !== tvg) add(this.byTvg, bare, t.id)
      add(this.byName, normName(t.name), t.id)
    }
  }

  /** names are only known when the <channel> element was seen */
  resolve(xmlId: string, names: string[] = []): string[] {
    const cached = this.cache.get(xmlId)
    if (cached && (cached.length || !names.length)) return cached
    let ids = this.byTvg.get(xmlId.toLowerCase())
    if (!ids) {
      for (const n of names) {
        ids = this.byName.get(normName(n))
        if (ids) break
      }
    }
    const out = ids ?? []
    this.cache.set(xmlId, out)
    return out
  }
}
