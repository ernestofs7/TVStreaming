import { describe, expect, it } from 'vitest'
import { parseM3U, parseM3UGuideUrls } from './m3u'

describe('parseM3UGuideUrls', () => {
  it('reads x-tvg-url and url-tvg', () => {
    expect(parseM3UGuideUrls('#EXTM3U x-tvg-url="https://a/g.xml.gz,https://b/g.xml"\n')).toEqual([
      'https://a/g.xml.gz',
      'https://b/g.xml',
    ])
    expect(parseM3UGuideUrls('#EXTM3U url-tvg="https://c/g.xml"')).toEqual(['https://c/g.xml'])
    expect(parseM3UGuideUrls('#EXTM3U\n')).toEqual([])
  })
})

describe('parseM3U', () => {
  it('parses attributes, name and url', () => {
    const out = parseM3U(`#EXTM3U
#EXTINF:-1 tvg-id="TN.ar" tvg-logo="http://x/logo.png" group-title="Noticias",TN
http://host/tn.m3u8
`)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({
      tvgId: 'TN.ar',
      logo: 'http://x/logo.png',
      group: 'Noticias',
      name: 'TN',
      url: 'http://host/tn.m3u8',
    })
  })

  it('handles commas inside quoted attributes', () => {
    const out = parseM3U(`#EXTINF:-1 tvg-name="A, B" group-title="Cine, Series",Canal X
http://host/x.ts`)
    expect(out[0].name).toBe('Canal X')
    expect(out[0].group).toBe('Cine, Series')
  })

  it('uses #EXTGRP, ignores #EXTVLCOPT and strips BOM/CRLF', () => {
    const out = parseM3U('﻿#EXTM3U\r\n#EXTINF:-1,Uno\r\n#EXTGRP:Deportes\r\n#EXTVLCOPT:http-user-agent=x\r\nhttp://h/1\r\n')
    expect(out).toHaveLength(1)
    expect(out[0].group).toBe('Deportes')
  })

  it('deduplicates by url and falls back to default group', () => {
    const out = parseM3U(`#EXTINF:-1,A
http://h/1
#EXTINF:-1,B
http://h/1
#EXTINF:-1,C
http://h/2`)
    expect(out.map((c) => c.name)).toEqual(['A', 'C'])
    expect(out[0].group).toBe('Sin categoría')
  })

  it('accepts unquoted and single-quoted attributes', () => {
    const out = parseM3U(`#EXTINF:-1 tvg-id=abc group-title='X',Y
http://h/1`)
    expect(out[0].tvgId).toBe('abc')
    expect(out[0].group).toBe('X')
  })
})
