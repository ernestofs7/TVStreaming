import { useState } from 'react'

export function Logo({ src, name, size = 40 }: { src: string; name: string; size?: number }) {
  const [failed, setFailed] = useState(false)
  const style = { width: size, height: size }
  const box = 'grid shrink-0 place-items-center overflow-hidden rounded-lg bg-white/[0.06]'
  if (!src || failed) {
    return (
      <div style={style} className={`${box} text-[11px] font-semibold text-zinc-400`}>
        {name.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 2).toUpperCase() || 'TV'}
      </div>
    )
  }
  return (
    <div style={style} className={box}>
      <img
        src={src}
        alt=""
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-full w-full object-contain p-1"
      />
    </div>
  )
}
