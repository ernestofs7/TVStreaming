export type StreamKind = 'hls' | 'mpegts' | 'unknown'

/** Guess the stream container from the URL. IPTV URLs often have no extension. */
export function detectKind(url: string): StreamKind {
  let path = url
  try {
    path = new URL(url).pathname
  } catch {
    /* keep raw */
  }
  path = path.toLowerCase()
  if (path.endsWith('.m3u8') || path.endsWith('.m3u')) return 'hls'
  if (path.endsWith('.ts') || path.endsWith('.flv')) return 'mpegts'
  return 'unknown'
}
