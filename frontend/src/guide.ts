import { useEffect, useRef, useState } from 'react'
import { go } from './api'
import STEPS from './guide.json'

export type Step = { id: string; to: string; show: string; say: string; do?: string[][] }
export const GUIDE = STEPS as Step[]

/** The guided tour: it opens each page, marks the part it talks about, and reads the text aloud. The voice was recorded before, so no AI is called. */
export function useGuide() {
  const [at, setAt] = useState(-1)
  const [speaking, setSpeaking] = useState(false)
  const [muted, setMuted] = useState(false)
  const sound = useRef<HTMLAudioElement>(undefined)
  const step = GUIDE[at]

  useEffect(() => {
    if (!step) return
    if (location.hash !== step.to) go(step.to)
    const voice = new Audio(`/guide/${step.id}.mp3`)
    voice.muted = muted
    voice.onended = voice.onpause = () => setSpeaking(false)
    voice.onplay = () => setSpeaking(true)
    voice.play().catch(() => setSpeaking(false)) // the browser wants a click first: the text is there, and the sound button plays it
    sound.current = voice
    let marked: Element | null = null, tries = 0
    const look = setInterval(() => { // the page may still be loading
      if (++tries > 40) return clearInterval(look)
      if (marked?.isConnected || !step.show) return
      marked = document.querySelector(step.show)
      if (!marked) return
      marked.classList.add('guided')
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches
      marked.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: marked.clientHeight > innerHeight * 0.7 || innerWidth < 760 ? 'start' : 'center' })
    }, 150)
    return () => { clearInterval(look); voice.pause(); marked?.classList.remove('guided') }
  }, [at]) // eslint-disable-line react-hooks/exhaustive-deps -- muting must not start the step again

  const hush = () => {
    const voice = sound.current
    if (!voice) return
    if (!muted && voice.paused) { voice.currentTime = 0; voice.play().catch(() => {}); return } // said already: say it again
    voice.muted = !muted
    setMuted(!muted)
  }
  const act = (what: string) => { if (what.startsWith('press ')) document.querySelector<HTMLElement>(what.slice(6))?.click(); else go(what) }
  return { at, step, speaking, muted, hush, act, start: () => setAt(0), next: () => setAt((n) => (n + 1 < GUIDE.length ? n + 1 : -1)), back: () => setAt((n) => Math.max(0, n - 1)), stop: () => setAt(-1) }
}
