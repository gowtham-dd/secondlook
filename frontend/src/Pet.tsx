import { useEffect, useState } from 'react'
import { Mark } from './icons'

const TRICKS = { jump: 900, hops: 1300, spin: 1000, flip: 1200, wiggle: 900, peek: 1700, zoom: 1500 } as const
type Trick = keyof typeof TRICKS
const NAMES = Object.keys(TRICKS) as Trick[]

/** The drone as a naughty pet. Every few seconds it plays another trick, never the same one twice. While it works, it spins. As a guide it stays calm. */
export function Pet({ height, busy = false, calm = false }: { height: number; busy?: boolean; calm?: boolean }) {
  const [trick, setTrick] = useState<Trick | ''>('')
  useEffect(() => {
    if (busy || calm || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let last: Trick | '' = '', timer = 0
    const rest = () => { setTrick(''); timer = setTimeout(play, 1800 + Math.random() * 1400) }
    const play = () => {
      const others = NAMES.filter((n) => n !== last)
      last = last ? others[Math.floor(Math.random() * others.length)] : 'jump'
      setTrick(last)
      timer = setTimeout(rest, TRICKS[last])
    }
    timer = setTimeout(play, 900)
    return () => { clearTimeout(timer); setTrick('') }
  }, [busy, calm])
  return <span className={`pet ${busy ? 'busy' : trick}`} aria-hidden="true"><i className="ground" /><span className="body"><Mark height={height} /></span></span>
}
