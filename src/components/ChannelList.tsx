import { useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { splitGroups, useFilteredChannels, useStore } from '../store'
import { ChannelFilters } from './ChannelFilters'
import { IconStar } from './icons'
import { Logo } from './Logo'

export function ChannelList() {
  const current = useStore((s) => s.current)
  const favorites = useStore((s) => s.favorites)
  const play = useStore((s) => s.play)
  const toggleFavorite = useStore((s) => s.toggleFavorite)
  const filtered = useFilteredChannels()
  const scrollRef = useRef<HTMLDivElement>(null)

  const virt = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 56,
    overscan: 8,
  })

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ChannelFilters />
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto">
        {filtered.length === 0 && <p className="p-6 text-center text-sm text-zinc-500">Sin resultados.</p>}
        <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
          {virt.getVirtualItems().map((row) => {
            const c = filtered[row.index]
            const fav = favorites.includes(c.url)
            const active = current?.id === c.id
            return (
              <div
                key={c.id}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  width: '100%',
                  height: row.size,
                  transform: `translateY(${row.start}px)`,
                }}
                onClick={() => play(c)}
                className={`group relative flex cursor-pointer items-center gap-3 px-3 transition-colors ${
                  active ? 'bg-accent/10' : 'hover:bg-raised'
                }`}
              >
                {active && <span className="absolute inset-y-2 left-0 w-[3px] rounded-r bg-accent" />}
                <Logo src={c.logo} name={c.name} />
                <div className="min-w-0 flex-1">
                  <div className={`truncate text-sm ${active ? 'font-semibold text-white' : 'text-zinc-200'}`}>
                    {c.name}
                  </div>
                  <div className="truncate text-xs text-zinc-500">{splitGroups(c.group)[0] ?? ''}</div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleFavorite(c.url)
                  }}
                  className={`grid h-8 w-8 place-items-center rounded-full transition-opacity hover:bg-white/10 ${
                    fav ? 'text-amber-400' : 'text-zinc-500 opacity-0 group-hover:opacity-100 focus-visible:opacity-100'
                  }`}
                  aria-label={fav ? 'Quitar de favoritos' : 'Agregar a favoritos'}
                >
                  <IconStar filled={fav} className="h-4 w-4" />
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
