import { useMemo } from 'react'
import { splitGroups, useFilteredChannels, useStore } from '../store'

export function ChannelFilters({ compact = false }: { compact?: boolean }) {
  const channels = useStore((s) => s.channels)
  const { query, group, onlyFavs, setQuery, setGroup, setOnlyFavs } = useStore()
  const filtered = useFilteredChannels()
  const groups = useMemo(() => [...new Set(channels.flatMap((c) => splitGroups(c.group)))].sort(), [channels])

  return (
    <div className={compact ? 'p-2 flex flex-wrap items-center gap-2' : 'p-2 space-y-2 border-b border-zinc-800'}>
      <input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Buscar canal…"
        className={`${compact ? 'flex-1 min-w-32' : 'w-full'} rounded bg-zinc-900 px-2 py-1.5 text-sm outline-none focus:ring-1 ring-sky-500`}
      />
      <div className={compact ? 'flex flex-1 min-w-48 gap-2' : 'flex gap-2'}>
        <select
          value={group}
          onChange={(e) => setGroup(e.target.value)}
          className="flex-1 min-w-0 rounded bg-zinc-900 px-2 py-1.5 text-sm"
        >
          <option value="">Todas las categorías</option>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <button
          onClick={() => setOnlyFavs(!onlyFavs)}
          className={`px-2 rounded text-sm ${onlyFavs ? 'bg-amber-600' : 'bg-zinc-900'}`}
          aria-pressed={onlyFavs}
          title="Solo favoritos"
        >
          ★
        </button>
      </div>
      <div className={compact ? 'text-xs text-zinc-500 whitespace-nowrap' : 'text-xs text-zinc-500'}>
        {filtered.length} / {channels.length} canales
      </div>
    </div>
  )
}
