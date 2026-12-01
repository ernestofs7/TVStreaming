import { useMemo } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Channel } from './lib/m3u'

interface State {
  channels: Channel[]
  current: Channel | null
  favorites: string[] // keyed by stream URL (stable across reloads)
  query: string
  group: string
  onlyFavs: boolean
  setChannels: (c: Channel[]) => void
  play: (c: Channel) => void
  toggleFavorite: (url: string) => void
  setQuery: (q: string) => void
  setGroup: (g: string) => void
  setOnlyFavs: (v: boolean) => void
}

export const useStore = create<State>()(
  persist(
    (set) => ({
      channels: [],
      current: null,
      favorites: [],
      query: '',
      group: '',
      onlyFavs: false,
      setChannels: (channels) => set({ channels }),
      play: (current) => set({ current }),
      toggleFavorite: (url) =>
        set((s) => ({
          favorites: s.favorites.includes(url)
            ? s.favorites.filter((u) => u !== url)
            : [...s.favorites, url],
        })),
      setQuery: (query) => set({ query }),
      setGroup: (group) => set({ group }),
      setOnlyFavs: (onlyFavs) => set({ onlyFavs }),
    }),
    { name: 'tvstreaming-prefs', partialize: (s) => ({ favorites: s.favorites }) },
  ),
)

/** A channel's group-title may hold several categories separated by ";" (iptv-org style). */
export const splitGroups = (g: string): string[] =>
  g.split(';').map((x) => x.trim()).filter(Boolean)

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()

/** Channels after applying the shared search / category / favorites filters. */
export function useFilteredChannels(): Channel[] {
  const channels = useStore((s) => s.channels)
  const favorites = useStore((s) => s.favorites)
  const query = useStore((s) => s.query)
  const group = useStore((s) => s.group)
  const onlyFavs = useStore((s) => s.onlyFavs)
  return useMemo(() => {
    const q = norm(query)
    return channels.filter(
      (c) =>
        (!group || splitGroups(c.group).includes(group)) &&
        (!onlyFavs || favorites.includes(c.url)) &&
        (!q || norm(c.name).includes(q)),
    )
  }, [channels, query, group, onlyFavs, favorites])
}
