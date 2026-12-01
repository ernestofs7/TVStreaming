import { useRef } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { useFilteredChannels, useStore } from '../store'
import { ChannelFilters } from './ChannelFilters'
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
    estimateSize: () => 52,
    overscan: 8,
  })

  return (
    <div className="flex flex-col h-full min-h-0">
      <ChannelFilters />
      <div ref={scrollRef} className="flex-1 overflow-auto min-h-0">
        <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
          {virt.getVirtualItems().map((row) => {
            const c = filtered[row.index]
            const fav = favorites.includes(c.url)
            return (
              <div
                key={c.id}
                style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: row.size, transform: `translateY(${row.start}px)` }}
                className={`flex items-center gap-2 px-2 cursor-pointer hover:bg-zinc-800 ${current?.url === c.url ? 'bg-zinc-800' : ''}`}
                onClick={() => play(c)}
              >
                <Logo src={c.logo} name={c.name} />
                <div className="flex-1 min-w-0">
                  <div className="truncate text-sm">{c.name}</div>
                  <div className="truncate text-xs text-zinc-500">{c.group}</div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleFavorite(c.url)
                  }}
                  className={fav ? 'text-amber-400' : 'text-zinc-600'}
                  aria-label={fav ? 'Quitar de favoritos' : 'Agregar a favoritos'}
                >
                  ★
                </button>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
