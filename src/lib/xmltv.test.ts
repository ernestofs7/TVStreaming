import { describe, expect, it } from 'vitest'
import {
  ChannelMatcher,
  XmltvScanner,
  decodeXml,
  normName,
  parseXmltvDate,
  type XmltvChannel,
  type XmltvProgramme,
} from './xmltv'

describe('parseXmltvDate', () => {
  it('applies the offset', () => {
    expect(parseXmltvDate('20261201180000 +0300')).toBe(Date.UTC(2026, 11, 1, 15, 0, 0))
    expect(parseXmltvDate('20261201180000 -0300')).toBe(Date.UTC(2026, 11, 1, 21, 0, 0))
  })
  it('treats missing offset as UTC and tolerates short forms', () => {
    expect(parseXmltvDate('20261201180000')).toBe(Date.UTC(2026, 11, 1, 18))
    expect(parseXmltvDate('202612011800 +0000')).toBe(Date.UTC(2026, 11, 1, 18))
  })
  it('returns NaN for garbage', () => {
    expect(parseXmltvDate('nope')).toBeNaN()
  })
})

describe('decodeXml / normName', () => {
  it('decodes entities and CDATA', () => {
    expect(decodeXml('Tom &amp; Jerry &#233; &#x41;')).toBe('Tom & Jerry é A')
    expect(decodeXml('<![CDATA[a < b]]>')).toBe('a < b')
  })
  it('normalizes names', () => {
    expect(normName('Telefé HD')).toBe('telefe')
    expect(normName('TN  (FHD)')).toBe('tn')
  })
})

const XML = `<?xml version="1.0"?><tv>
<channel id="tn.ar"><display-name>TN</display-name><display-name lang="es">Todo Noticias</display-name></channel>
<programme start="20261201180000 +0000" stop="20261201190000 +0000" channel="tn.ar">
  <title lang="es">Noticias &amp; m&#225;s</title><desc>Resumen</desc></programme>
<programme start="20261201190000 +0000" channel="tn.ar"><title>Sin stop</title></programme>
</tv>`

describe('XmltvScanner', () => {
  const run = (chunks: string[]) => {
    const ch: XmltvChannel[] = []
    const pr: XmltvProgramme[] = []
    const s = new XmltvScanner((c) => ch.push(c), (p) => pr.push(p))
    chunks.forEach((c) => s.push(c))
    return { ch, pr }
  }

  it('parses channels and programmes', () => {
    const { ch, pr } = run([XML])
    expect(ch).toEqual([{ id: 'tn.ar', names: ['TN', 'Todo Noticias'] }])
    expect(pr).toHaveLength(2)
    expect(pr[0]).toMatchObject({ channel: 'tn.ar', title: 'Noticias & más', desc: 'Resumen' })
    expect(pr[1].stop - pr[1].start).toBe(30 * 60000)
  })

  it('gives the same result when the input is split in tiny chunks', () => {
    const whole = run([XML])
    const parts = run(XML.match(/[\s\S]{1,7}/g)!)
    expect(parts).toEqual(whole)
  })
})

describe('ChannelMatcher', () => {
  const m = new ChannelMatcher([
    { id: '1', tvgId: 'TN.ar', name: 'TN' },
    { id: '2', tvgId: '', name: 'Telefé HD' },
    { id: '3', tvgId: '', name: 'Telefe SD' },
  ])
  it('matches by tvg-id case-insensitively', () => {
    expect(m.resolve('tn.AR')).toEqual(['1'])
  })
  it('ignores the @quality suffix of tvg-ids', () => {
    const q = new ChannelMatcher([{ id: '9', tvgId: '3ABNLatino.us@SD', name: 'x' }])
    expect(q.resolve('3ABNLatino.us')).toEqual(['9'])
  })
  it('falls back to normalized display names, many-to-one', () => {
    expect(m.resolve('telefe.ar', ['Telefe'])).toEqual(['2', '3'])
  })
  it('returns empty when nothing matches', () => {
    expect(m.resolve('zzz', ['Otro'])).toEqual([])
  })
})
