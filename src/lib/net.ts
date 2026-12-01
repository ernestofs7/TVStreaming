/** Base URL of the CORS proxy (see /worker). Empty = no proxy configured. */
export const PROXY_URL: string = (import.meta.env.VITE_PROXY_URL as string | undefined) ?? ''

export function viaProxy(url: string): string {
  return `${PROXY_URL}?url=${encodeURIComponent(url)}`
}

/** Fetch text directly; if blocked (CORS/mixed content) retry through the proxy. */
export async function fetchText(url: string): Promise<string> {
  try {
    const r = await fetch(url)
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return await r.text()
  } catch (err) {
    if (!PROXY_URL) {
      throw new Error(
        `No se pudo descargar la lista (probablemente CORS). Configurá VITE_PROXY_URL o subí el archivo. (${String(err)})`,
      )
    }
    const r = await fetch(viaProxy(url))
    if (!r.ok) throw new Error(`Proxy HTTP ${r.status}`)
    return await r.text()
  }
}
