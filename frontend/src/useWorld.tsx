import { useEffect, useRef, useState, type RefObject } from 'react'
import type { World } from './world'

/** Starts the 3D site in a canvas. The 3D code is loaded only when a page needs it. */
export function useWorld(map: boolean): [RefObject<HTMLCanvasElement | null>, World | null, boolean] {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [world, setWorld] = useState<World | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let made: World | undefined, gone = false
    import('./world').then(({ makeWorld }) => {
      if (gone) return
      made = makeWorld(canvas.current!, map)
      setWorld(made)
    }).catch(() => setFailed(true)) // no 3D in this browser: a still picture stays
    const move = (e: PointerEvent) => made?.look((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1)
    addEventListener('pointermove', move, { passive: true })
    return () => { gone = true; removeEventListener('pointermove', move); made?.stop() }
  }, [map])
  return [canvas, world, failed]
}
