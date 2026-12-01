import { useMemo } from 'react'
import { splitGroups, useFilteredChannels, useStore } from '../store'
import { IconSearch, IconStar } from './icons'

export function ChannelFilters({ compact = false }: { compact?: boolean }) {
  const channels = useStore((s) => s.channels)
  const { query, group, onlyFavs, setQuery, setGroup, setOnlyFavs } = useStore()
  const filtered = useFilteredChannels()
  const groups = useMemo(() => [...new Set(channels.flatMap((c) => splitGroups(c.group)))].sort(), [channels])

  return (
    <div className={compact ? 'flex flex-wrap items-center gap-2 p-2.5' : 'space-y-2 border-b border-line p-3'}>
      <div className={`relative ${compact ? 'min-w-40 flex-1' : ''}`}>
        <IconSearch className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar canal…"
          className="field pl-9"
        />
      </div>
      <div className={`flex gap-2 ${compact ? 'min-w-48 flex-1' : ''}`}>
        <select value={group} onChange={(e) => setGroup(e.target.value)} className="field min-w-0 flex-1">
          <option value="">Todas las categorías</option>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <button
          onClick={() => setOnlyFavs(!onlyFavs)}
          className={`btn btn-icon shrink-0 ${onlyFavs ? 'border-amber-400/50 text-amber-400' : 'text-zinc-400'}`}
          aria-pressed={onlyFavs}
          aria-label="Solo favoritos"
          title="Solo favoritos"
        >
          <IconStar filled={onlyFavs} className="h-4 w-4" />
        </button>
      </div>
      <div className="whitespace-nowrap text-xs text-zinc-500">
        {filtered.length.toLocaleString('es-AR')} de {channels.length.toLocaleString('es-AR')} canales
      </div>
    </div>
  )
}
