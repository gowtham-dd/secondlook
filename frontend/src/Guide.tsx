import { useEffect, useRef, useState } from 'react'
import { go } from './api'
import STEPS from './guide.json'
import { Icon } from './icons'
import { Pet } from './Pet'

/** "first" happens before the voice and "then" after it: "play", "press" or "show", each with the part of the page it is for. */
type Step = { id: string; to: string; show: string; say: string; first?: string; then?: string }
const GUIDE = STEPS as Step[]
const GAP = 5000 // the pause before the next step
const CORNER = 30
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const voice = new Audio() // one for all steps, because a browser allows sound for the one that was started by a click

/** The guided tour. Only the drone is on the screen: it flies to each part, lights it up, explains it by voice, and goes on by itself.
    The voice was recorded before, so no AI is called. Without sound, the same words are written below. */
export function Guide({ end }: { end: () => void }) {
  const [at, setAt] = useState(0)
  const [paused, setPaused] = useState(false)
  const [muted, setMuted] = useState(false)
  const [silent, setSilent] = useState(false) // the browser did not allow sound
  const [phase, setPhase] = useState<'fly' | 'talk' | 'gap'>('fly')
  const drone = useRef<HTMLDivElement>(null), light = useRef<HTMLDivElement>(null), pause = useRef<HTMLButtonElement>(null)
  const target = useRef<Element>(null), held = useRef(false), leaving = useRef(false)
  const step = GUIDE[at]

  useEffect(() => { pause.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => fly(drone.current!, light.current!, target, leaving), [])
  useEffect(() => { voice.muted = muted }, [muted])
  useEffect(() => {
    held.current = paused
    if (paused) voice.pause()
    else if (phase === 'talk' && !voice.ended) voice.play().catch(() => setSilent(true))
  }, [paused]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { // whoever opens another page, or presses Escape, wants to look alone
    const moved = () => { if (location.hash.split('/')[1] !== step.to.split('/')[1]) end() }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && end()
    addEventListener('hashchange', moved)
    addEventListener('keydown', key)
    return () => { removeEventListener('hashchange', moved); removeEventListener('keydown', key) }
  }, [step, end])

  useEffect(() => {
    let over = false
    /** Waits, but not while the tour is paused. */
    const wait = async (ms: number, done = () => false) => {
      for (let last = performance.now(); ms > 0 && !over && !done();) {
        await new Promise((r) => setTimeout(r, 60))
        const now = performance.now()
        if (!held.current) ms -= now - last
        last = now
      }
    }
    const show = async (what: string) => {
      let found: Element | null = null
      await wait(8_000, () => !!(found = document.querySelector(what)))
      if (over || !found) return
      target.current = found
      const { top, height } = (found as Element).getBoundingClientRect()
      scrollTo({ top: top + scrollY - Math.max(110, (innerHeight - height) / 2 - 20), behavior: calm() ? 'auto' : 'smooth' })
      await wait(900)
    }
    const act = async (what = '') => {
      for (const one of what.split(', ').filter(Boolean)) {
        if (over) return
        const [verb, part] = [one.slice(0, one.indexOf(' ')), one.slice(one.indexOf(' ') + 1)]
        if (verb === 'show') await show(part)
        else if (verb === 'press') { document.querySelector<HTMLElement>(part)?.click(); await wait(400) }
        else document.querySelector<HTMLVideoElement>(part)?.play().catch(() => {})
      }
    }
    async function run() {
      setPhase('fly')
      target.current = null
      if (location.hash !== step.to) { go(step.to); await wait(350) }
      if (step.show) await show(step.show); else { scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); await wait(900) }
      await act(step.first)
      if (over) return
      let spoken = true
      voice.src = `/guide/${step.id}.mp3`
      setPhase('talk')
      await voice.play().catch((e: Error) => { if (e.name !== 'AbortError') spoken = false })
      if (over) return
      setSilent(!spoken)
      await wait(spoken ? 60_000 : step.say.split(' ').length * 380, () => spoken && (voice.ended || !!voice.error))
      if (over) return
      if (step.then) { setPhase('fly'); await act(step.then) }
      if (over) return
      if (at === GUIDE.length - 1) { leaving.current = true; await wait(1100); if (!over) end(); return }
      setPhase('gap')
      await wait(GAP)
      if (!over) setAt(at + 1)
    }
    run()
    return () => { over = true; voice.pause() }
  }, [at]) // eslint-disable-line react-hooks/exhaustive-deps -- muting or pausing must not start the step again

  return (
    <div className="tour" role="region" aria-label="Guided tour">
      <div className="light" ref={light} aria-hidden="true" />
      <div className="flyer" ref={drone} aria-hidden="true"><Pet height={84} /><span className={`wave ${phase === 'talk' && !paused && !muted && !silent ? 'on' : ''}`}><i /><i /><i /><i /></span></div>
      {(muted || silent) && <p className="words" aria-live="polite">{step.say}</p>}
      <div className={`remote ${phase === 'gap' ? 'gap' : ''} ${paused ? 'held' : ''}`}>
        <button ref={pause} onClick={() => setPaused(!paused)} aria-label={paused ? 'Go on' : 'Pause'} title={paused ? 'Go on' : 'Pause'}>{paused ? <Icon name="play" size={22} /> : <span className="two" />}</button>
        <button onClick={() => setMuted(!muted)} aria-label={muted ? 'Turn the voice on' : 'Turn the voice off and read'} title={muted ? 'Voice on' : 'Voice off'}><span className={`wave ${muted ? 'off' : ''}`}><i /><i /><i /><i /></span></button>
        <span>{at + 1} of {GUIDE.length}</span>
        {at < GUIDE.length - 1 && <button className="next" onClick={() => { setPaused(false); setAt(at + 1) }}>Next<i /></button>}
        <button onClick={end} aria-label="Stop the tour" title="Stop the tour"><Icon name="close" size={14} /></button>
      </div>
    </div>
  )
}

/** Moves the drone and the light like things with weight: they start and stop softly, and follow their part while the page scrolls. */
function fly(drone: HTMLDivElement, light: HTMLDivElement, target: React.RefObject<Element | null>, leaving: React.RefObject<boolean>) {
  const w = drone.offsetWidth, h = drone.offsetHeight, still = calm()
  const home = () => ({ x: innerWidth - w - CORNER, y: innerHeight - h - CORNER })
  let { x, y } = home(), vx = 0, vy = 0, last = performance.now(), frame = 0, lit: Element | null = null
  const box = { l: 0, t: 0, r: 0, b: 0 }
  const draw = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.04), part = target.current?.isConnected ? target.current : null
    last = now
    let goal = leaving.current ? home() : { x: (innerWidth - w) / 2, y: innerHeight * 0.4 - h / 2 }
    light.classList.toggle('on', !!part && !leaving.current)
    if (part && !leaving.current) {
      const r = part.getBoundingClientRect()
      const to = { l: Math.max(8, r.left - 12), t: Math.max(8, r.top - 12), r: Math.min(innerWidth - 8, r.right + 12), b: Math.min(innerHeight - 8, r.bottom + 12) }
      const ease = still || !lit ? 1 : 1 - Math.exp(-dt * 9)
      for (const k of ['l', 't', 'r', 'b'] as const) box[k] += (to[k] - box[k]) * ease
      light.style.transform = `translate(${box.l}px, ${box.t}px)`
      light.style.width = `${Math.max(0, box.r - box.l)}px`
      light.style.height = `${Math.max(0, box.b - box.t)}px`
      goal = beside(to, w, h)
    }
    lit = part
    if (still) { x = goal.x; y = goal.y } else {
      vx += ((goal.x - x) * 16 - vx * 7.4) * dt
      vy += ((goal.y - y) * 16 - vy * 7.4) * dt
      x += vx * dt
      y += vy * dt
    }
    drone.style.transform = `translate(${x}px, ${y + (still ? 0 : Math.sin(now / 420) * 5)}px) rotate(${Math.max(-22, Math.min(22, vx * 0.03))}deg)`
    frame = requestAnimationFrame(draw)
  }
  frame = requestAnimationFrame(draw)
  return () => cancelAnimationFrame(frame)
}

/** A place next to the lit part where the drone hides as little as possible. */
function beside(r: { l: number; t: number; r: number; b: number }, w: number, h: number) {
  const middle = Math.max(90, Math.min(innerHeight - h - 90, (r.t + r.b - h) / 2))
  if (r.r + w + 24 < innerWidth) return { x: r.r + 14, y: middle }
  if (r.l - w - 24 > 0) return { x: r.l - w - 14, y: middle }
  const x = Math.max(8, r.r - w - 40)
  if (r.b + h + 90 < innerHeight) return { x, y: r.b + 8 }
  return { x, y: Math.max(8, r.t - h * 0.72) } // sits on the upper edge
}
