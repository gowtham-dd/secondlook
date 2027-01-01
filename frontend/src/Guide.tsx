import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { go } from './api'
import STEPS from './guide.json'
import { Icon } from './icons'
import { Pet } from './Pet'

/** What happens on the page: [verb, part of the page, text]. "first" happens before the voice, "with" while it speaks.
    press and type: the pointer goes there and clicks. point: it only shows where to click, because a real click would leave the page.
    at: waits until the voice reaches these words. quiet: a click without the pointer, to tidy up. */
type Act = [verb: string, part: string, text?: string]
/** Without "to", the step stays on the open page. */
type Step = { id: string; to?: string; show: string; say: string; first?: Act[]; with?: Act[] }
const GUIDE = STEPS as Step[]
const pageOf = (at: number) => GUIDE.slice(0, at + 1).findLast((s) => s.to)!.to!
const GAP = 1500 // clicking, opening the next page and flying there take three to five seconds more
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
  const drone = useRef<HTMLDivElement>(null), light = useRef<HTMLDivElement>(null), hand = useRef<HTMLDivElement>(null), lit = useRef<Element>(null), pause = useRef<HTMLButtonElement>(null)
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
    let over = false, silentFor = -1 // milliseconds of reading, when there is no sound
    /** Waits, but not while the tour is paused. */
    const wait = async (ms: number, done = () => false) => {
      for (let last = performance.now(); ms > 0 && !over && !done();) {
        await new Promise((r) => setTimeout(r, 60))
        const now = performance.now()
        if (!held.current) { ms -= now - last; if (silentFor >= 0) silentFor += now - last }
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
    const reading = step.say.split(' ').length * 380
    /** How much of the text was spoken, from 0 to 1. */
    const spokenPart = () => (silentFor >= 0 ? silentFor / reading : voice.ended || voice.error ? 1 : voice.duration ? voice.currentTime / voice.duration : 0)
    /** The pointer appears, goes to a part of the page, and clicks. It is only there for a click. */
    const click = async (it: Element, talking: boolean) => {
      const box = () => it.getBoundingClientRect(), middle = () => { const r = box(); return r.top + r.height / 2 }, low = innerHeight - 130 // the buttons of the tour are below
      const seen = () => middle() > (it.closest('.top') ? 0 : 110) && middle() < low || !!it.closest('.tour')
      if (!seen() && talking && !lit.current?.contains(it)) return // the page stays where the voice is
      if (!seen()) {
        scrollBy({ top: middle() < low ? middle() - 180 : middle() - low + 20, behavior: calm() ? 'auto' : 'smooth' })
        let before = -1, same = 0
        await wait(1500, () => { same = scrollY === before ? same + 1 : 0; before = scrollY; return same > 2 })
      }
      const arrow = hand.current
      if (over || !arrow) return
      let goal = [0, 0]
      const put = () => { const r = box(), old = goal; goal = [r.left + Math.min(r.width / 2, 260), r.top + r.height / 2]; arrow.style.transform = `translate3d(${goal[0]}px, ${goal[1]}px, 0)`; return Math.hypot(goal[0] - old[0], goal[1] - old[1]) }
      if (!arrow.style.transform || calm()) { arrow.style.transition = 'opacity .2s'; arrow.style.transform = `translate3d(${innerWidth / 2}px, ${innerHeight * 0.7}px, 0)`; arrow.getBoundingClientRect(); arrow.style.transition = calm() ? 'none' : '' }
      arrow.classList.add('on')
      put()
      for (let n = 0; n < 4; n++) { await wait(850); if (over) return; if (put() < 4) break } // the part may have moved meanwhile
      arrow.classList.add('down')
      await wait(260)
      arrow.classList.remove('down')
      await wait(120)
    }
    const away = () => hand.current?.classList.remove('on')
    const show = async (what: string) => {
      let found: Element | null = null
      await wait(9000, () => !!(found = document.querySelector(what)))
      lit.current = found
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
    const act = async (all: Act[] = [], talking = false) => {
      for (const [verb, part, text = ''] of all) {
        if (verb === 'at') { const from = step.say.indexOf(part) / step.say.length; await wait(60_000, () => spokenPart() >= from); continue }
        if (verb === 'quiet') { document.querySelector<HTMLElement>(part)?.click(); await wait(60); continue }
        await wait(4000, () => !!document.querySelector(part))
        const it = document.querySelector<HTMLElement>(part)
        if (over || !it) return
        if (verb === 'type' && (it as HTMLInputElement).value === text) continue
        await click(it, talking)
        if (over) return
        if (verb === 'play') (it as HTMLVideoElement).play().catch(() => {})
        if (verb === 'press') it.click()
        if (verb === 'type') await type(it as HTMLInputElement, text)
        else await wait(450)
        away()
      }
    }
    /** Letter by letter, like a person, so the visitor sees what to do. */
    const type = async (field: HTMLInputElement, text: string) => {
      const put = (value: string) => {
        Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value')!.set!.call(field, value) // the way React notices a change
        field.dispatchEvent(new Event(field.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
      }
      away() // the pointer would hide the letters
      await wait(200)
      const letters = field.type === 'text' || field.type === 'search'
      for (let n = letters ? 1 : text.length; n <= text.length && !over; n++) { put(text.slice(0, n)); await wait(letters ? 75 : 500) }
    }
    async function run() {
      setPhase('fly')
      const elsewhere = location.hash.split('/')[1] !== page.split('/')[1] // also when somebody pressed Next before the page was open
      const open = elsewhere && (document.querySelector(`.top nav a[href="${page}"]`) ?? document.querySelector(`main a[href="${page}"]`))
      if (!open || !lit.current?.contains(open)) pilot.current!.dark() // the next page may be opened from the lit part
      if (open) { await click(open, false); if (over) return }
      if (elsewhere || (step.to && location.hash !== step.to)) { go(page); await wait(200); away() }
      pilot.current!.dark()
      await act(step.first)
      if (over) return
      if (step.show) await show(step.show)
      else { scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); await wait(300); await settle(); if (!over) await wait(pilot.current!.to(null)) }
      if (over) return
      let spoken = true
      voice.src = `/guide/${step.id}.mp3`
      setPhase('talk')
      await voice.play().catch((e: Error) => { if (e.name !== 'AbortError') spoken = false })
      if (over) return
      setSilent(!spoken)
      if (!spoken) silentFor = 0
      const doing = act(step.with, true)
      await wait(spoken ? 60_000 : reading, () => spoken && (voice.ended || !!voice.error))
      await doing
      if (over) return
      if (at === GUIDE.length - 1) { await wait(pilot.current!.to('home')); if (!over) end(); return }
      setPhase('gap')
      await wait(GAP)
      if (!over) setAt(at + 1)
    }
    run()
    return () => { over = true; away(); voice.pause() }
  }, [at]) // eslint-disable-line react-hooks/exhaustive-deps -- muting or pausing must not start the step again

  return (
    <div className="tour" role="region" aria-label="Guided tour">
      <div className="light" ref={light} aria-hidden="true" />
      <div className="flyer" ref={drone} aria-hidden="true"><Pet height={84} calm /><span className={`wave ${phase === 'talk' && !paused && !muted && !silent ? 'on' : ''}`}><i /><i /><i /><i /></span></div>
      <div className="hand" ref={hand} aria-hidden="true"><i /><svg width="42" height="51" viewBox="0 0 14 17" shapeRendering="crispEdges"><path fill="#fff" d="M0 0h2v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1v2H8v2h1v2h1v2H7v-2H6v-2H5v1H4v1H3v1H0z" /><path fill="#3c1c11" d="M1 1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1H7v2h1v2h1v1H8v-1H7v-2H6v-2H5v1H4v1H3v1H2v1H1z" /></svg></div>
      {(muted || silent) && <p className="subtitles" aria-live="polite">{step.say}</p>}
      <div className={`remote ${phase === 'gap' ? 'gap' : ''} ${paused ? 'held' : ''}`} style={{ '--gap': `${GAP}ms` } as CSSProperties}>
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
