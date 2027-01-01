import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { go } from './api'
import STEPS from './guide.json'
import { Icon } from './icons'
import { Pet } from './Pet'

/** What the drone does on the page: [verb, part of the page, text], or ["wait", milliseconds]. "first" happens before the voice, "with" while it speaks. */
type Act = [verb: string, part: string, text?: string]
/** Without "to", the step stays on the open page. */
type Step = { id: string; to?: string; show: string; say: string; first?: Act[]; with?: Act[] }
const GUIDE = STEPS as Step[]
const pageOf = (at: number) => GUIDE.slice(0, at + 1).findLast((s) => s.to)!.to!
const gapAfter = (at: number) => (GUIDE[at + 1]?.to ? 3000 : 1500) // opening the next page and flying there takes two to four seconds more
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
  const pilot = useRef<Pilot>(undefined), held = useRef(false)
  const step = GUIDE[at], page = pageOf(at)

  useEffect(() => { pause.current?.focus({ preventScroll: true }) }, [])
  useEffect(() => () => { dispatchEvent(new Event('tour-over')) }, [])
  useEffect(() => { pilot.current = fly(drone.current!, light.current!); return pilot.current.stop }, [])
  useEffect(() => { voice.muted = muted }, [muted])
  useEffect(() => {
    held.current = paused
    if (paused) voice.pause()
    else if (phase === 'talk' && !voice.ended) voice.play().catch(() => setSilent(true))
  }, [paused]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { // whoever opens another page, or presses Escape, wants to look alone
    const moved = () => { if (location.hash.split('/')[1] !== page.split('/')[1]) end() }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && end()
    addEventListener('hashchange', moved)
    addEventListener('keydown', key)
    return () => { removeEventListener('hashchange', moved); removeEventListener('keydown', key) }
  }, [page, end])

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
    /** A new page keeps the browser busy for a moment. Nothing flies until it draws smoothly again. */
    const settle = async () => {
      let since = performance.now(), last = since, frame = 0
      const look = (now: number) => { if (now - last > 40) since = now; last = now; frame = requestAnimationFrame(look) }
      frame = requestAnimationFrame(look)
      await wait(3000, () => last - since > 400)
      cancelAnimationFrame(frame)
    }
    const show = async (what: string) => {
      let found: Element | null = null
      await wait(9000, () => !!(found = document.querySelector(what)))
      await settle()
      if (over || !found) return
      const { top, height } = (found as Element).getBoundingClientRect()
      const goal = Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, top + scrollY - Math.max(110, (innerHeight - height) / 2 - 20)))
      if (Math.abs(goal - scrollY) > 1) { // first the page, then the drone: new pictures come into view, and drawing them takes a moment
        scrollTo({ top: goal, behavior: calm() ? 'auto' : 'smooth' })
        await wait(1200, () => Math.abs(goal - scrollY) < 2)
        await wait(120)
        await settle()
      }
      if (over) return
      await wait(pilot.current!.to(found))
      if (!over) pilot.current!.shine()
      await wait(350)
    }
    const act = async (all: Act[] = []) => {
      for (const [verb, part, text = ''] of all) {
        if (verb === 'wait') { await wait(+part); continue }
        await wait(4000, () => !!document.querySelector(part))
        const it = document.querySelector<HTMLElement>(part)
        if (over || !it) return
        if (verb === 'play') (it as HTMLVideoElement).play().catch(() => {})
        if (verb === 'press') { it.animate({ scale: [1, 0.88, 1.05, 1], outline: ['0 solid #ffc400', '8px solid #ffc400', '0 solid #ffc400'] }, 420); await wait(300); if (!over) it.click(); await wait(250) }
        if (verb === 'type') await type(it as HTMLInputElement, text)
      }
    }
    /** Letter by letter, like a person, so the visitor sees what to do. */
    const type = async (field: HTMLInputElement, text: string) => {
      const put = (value: string) => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value) // the way React notices a change
        field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
      }
      if (field.value === text) return
      await wait(700)
      const letters = field.type === 'text' || field.type === 'search'
      for (let n = letters ? 1 : text.length; n <= text.length && !over; n++) { put(text.slice(0, n)); await wait(letters ? 75 : 500) }
    }
    async function run() {
      setPhase('fly')
      pilot.current!.dark()
      if (step.to && location.hash !== step.to) { await wait(280); if (over) return; go(step.to); await wait(200) }
      await act(step.first)
      if (over) return
      if (step.show) await show(step.show)
      else { scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); await wait(300); await settle(); if (!over) await wait(pilot.current!.to(null)) }
      if (over) return
      let spoken = true
      voice.src = `/guide/${step.id}.mp3`
      setPhase('talk')
      const doing = act(step.with)
      await voice.play().catch((e: Error) => { if (e.name !== 'AbortError') spoken = false })
      if (over) return
      setSilent(!spoken)
      await wait(spoken ? 60_000 : step.say.split(' ').length * 380, () => spoken && (voice.ended || !!voice.error))
      await doing
      if (over) return
      if (at === GUIDE.length - 1) { await wait(pilot.current!.to('home')); if (!over) end(); return }
      setPhase('gap')
      await wait(gapAfter(at))
      if (!over) setAt(at + 1)
    }
    run()
    return () => { over = true; voice.pause() }
  }, [at]) // eslint-disable-line react-hooks/exhaustive-deps -- muting or pausing must not start the step again

  return (
    <div className="tour" role="region" aria-label="Guided tour">
      <div className="light" ref={light} aria-hidden="true" />
      <div className="flyer" ref={drone} aria-hidden="true"><Pet height={84} calm /><span className={`wave ${phase === 'talk' && !paused && !muted && !silent ? 'on' : ''}`}><i /><i /><i /><i /></span></div>
      {(muted || silent) && <p className="subtitles" aria-live="polite">{step.say}</p>}
      <div className={`remote ${phase === 'gap' ? 'gap' : ''} ${paused ? 'held' : ''}`} style={{ '--gap': `${gapAfter(at)}ms` } as CSSProperties}>
        <button ref={pause} onClick={() => setPaused(!paused)} aria-label={paused ? 'Go on' : 'Pause'} title={paused ? 'Go on' : 'Pause'}>{paused ? <Icon name="play" size={22} /> : <span className="two" />}</button>
        <button onClick={() => setMuted(!muted)} aria-label={muted ? 'Turn the voice on' : 'Turn the voice off and read'} title={muted ? 'Voice on' : 'Voice off'}><span className={`wave ${muted ? 'off' : ''}`}><i /><i /><i /><i /></span></button>
        <span>{at + 1} of {GUIDE.length}</span>
        {at < GUIDE.length - 1 && <button className="next" onClick={() => { setPaused(false); setAt(at + 1) }}>Next<i /></button>}
        <button onClick={end} aria-label="Stop the tour" title="Stop the tour"><Icon name="close" size={14} /></button>
      </div>
    </div>
  )
}

type Pilot = { to: (part: Element | 'home' | null) => number; shine: () => void; dark: () => void; stop: () => void }

/** The drone moves with one CSS transition for each flight. The browser does that beside the page, so a busy page cannot make it stutter.
    The light stays on its part while the page moves. */
function fly(drone: HTMLDivElement, light: HTMLDivElement): Pilot {
  const w = drone.offsetWidth, h = drone.offsetHeight, still = calm(), body = drone.firstElementChild as HTMLElement
  const home = () => ({ x: innerWidth - w - CORNER, y: innerHeight - h - CORNER })
  let at = home(), lit: Element | null = null, frame = 0, off = 0, landed = 0
  const around = (part: Element) => {
    const r = part.getBoundingClientRect()
    return { l: Math.max(8, r.left - 12), t: Math.max(8, r.top - 12), r: Math.min(innerWidth - 8, r.right + 12), b: Math.min(innerHeight - 8, r.bottom + 12) }
  }
  const put = ({ x, y }: { x: number; y: number }) => {
    const far = Math.hypot(x - at.x, y - at.y), ms = still || far < 2 ? 0 : Math.min(1500, 650 + far * 0.7)
    drone.style.transition = `transform ${ms}ms cubic-bezier(.45, .05, .2, 1)`
    drone.style.transform = `translate3d(${x}px, ${y}px, 0)`
    const lean = Math.max(-16, Math.min(16, (x - at.x) * 0.04))
    if (ms && Math.abs(lean) > 2) body.animate({ rotate: ['0deg', `${lean}deg`, `${-lean * 0.35}deg`, '0deg'], offset: [0, 0.35, 0.8, 1], easing: 'ease-in-out' }, ms)
    at = { x, y }
    landed = performance.now() + ms
    return ms
  }
  const follow = (now: number) => {
    if (lit?.isConnected) {
      const r = around(lit)
      light.style.transform = `translate3d(${r.l}px, ${r.t}px, 0)`
      light.style.width = `${Math.max(0, r.r - r.l)}px`
      light.style.height = `${Math.max(0, r.b - r.t)}px`
      const goal = beside(r, w, h)
      if (now < landed || Math.hypot(goal.x - at.x, goal.y - at.y) < 30) off = now
      else if (now - off > 350) { put(goal); off = now } // the visitor scrolled, or the part grew
    } else if (lit) dark()
    frame = requestAnimationFrame(follow)
  }
  let next: Element | null = null
  const dark = () => { lit = null; light.classList.remove('on') }
  drone.style.transform = `translate3d(${at.x}px, ${at.y}px, 0)`
  frame = requestAnimationFrame(follow)
  return {
    to: (part) => {
      dark()
      next = part === 'home' ? null : part
      return put(part === 'home' ? home() : part ? beside(around(part), w, h) : { x: (innerWidth - w) / 2, y: innerHeight * 0.4 - h / 2 })
    },
    shine: () => { lit = next; off = performance.now(); if (lit) light.classList.add('on') },
    dark,
    stop: () => cancelAnimationFrame(frame),
  }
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
