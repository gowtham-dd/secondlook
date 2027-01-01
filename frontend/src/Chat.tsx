import { useCallback, useEffect, useRef, useState } from 'react'
import { call, clock, go, place, useData, watch } from './api'
import { Icon, type IconName } from './icons'
import { By } from './parts'
import { Pet } from './Pet'
import { Guide } from './Guide'
import type { Chatted, Rec } from './types'
import { talk, type Heard, type Line } from './voice'

type Turn = Partial<Chatted> & { question: string; error?: string; spoken?: boolean }
const IDEAS: [IconName, string][] = [['fire', 'Open the most serious alert'], ['note', 'What objects were in the crowd video?'], ['person', 'Find a guy in a blue shirt']]
/** Small things to click on each page, so nobody has to think of a question first. */
const QUICK: Record<string, string[]> = {
  dashboard: ['Open the most serious alert', 'Show all truck events', 'Start the night patrol'],
  watch: ['What happened in this video?', 'What objects were in it?', 'Show its alerts'],
  search: ['Find a red car', 'Find a guy in a blue shirt', 'Show all groups of people'],
  live: ['Open the most serious alert', 'Watch the crowd video live'],
  try: ['Test a person at the fence at 2 am', 'Test smoke at the storage at 2 pm'],
  control: ['Which site needs me first?', 'How many sites are calm?'],
  profile: ['How much AI did I use today?', 'How much is left?'],
}

/** Opened from the dashboard. It then stays beside the other pages, because it moves the screen, and closes on the home page. */
export function Chat({ page, tour }: { page: string; tour: boolean }) {
  const [open, setOpen] = useState(false)
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState('')
  const [voice, setVoice] = useState<'off' | 'starting' | 'on'>('off')
  const [note, setNote] = useState('')
  const [touring, setTouring] = useState(false)
  const landed = useCallback(() => setTouring(false), [])
  const [greeted, setGreeted] = useState(false), [arrived] = useState(page) // the card comes back with every refresh
  const line = useRef<Line>(undefined), wanted = useRef(0), body = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), opener = useRef<HTMLButtonElement>(null)
  const canTalk = useData<{ voice: boolean }>('/api/health').data?.voice && !!navigator.mediaDevices
  const last = turns[turns.length - 1], busy = voice === 'off' && !!last && !last.spoken && last.answer === undefined && !last.error

  useEffect(() => () => line.current?.stop(), [])
  useEffect(() => { if (page === 'home') close() }, [page]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tour) show() }, [tour]) // eslint-disable-line react-hooks/exhaustive-deps -- the home page can start the tour
  useEffect(() => { if (open && matchMedia('(hover: hover)').matches) input.current?.focus() }, [open])
  useEffect(() => { body.current?.scrollTo({ top: body.current.scrollHeight, behavior: 'smooth' }) }, [turns, voice])

  async function ask(question: string) {
    question = question.trim()
    if (!question || busy) return
    if (voice !== 'off') hangUp()
    const history = turns.filter((t) => t.answer && t.question).slice(-4).map((t) => ({ question: t.question.slice(0, 300), answer: t.answer!.slice(0, 1000), proof: (t.records ?? []).slice(0, 6).map((r) => `recording ${r.site}, frame ${r.frame}, ${r.time}: ${r.text}`.slice(0, 300)) }))
    setTurns([...turns, { question }])
    setText('')
    setNote('')
    const done: Turn = await call<Chatted>('/api/chat', { message: question, at: location.hash.slice(0, 200), history }).then((reply) => ({ question, ...reply }), (e: Error) => ({ question, error: e.message }))
    setTurns((all) => all.map((t) => (t.question === question && t.answer === undefined && !t.error ? done : t)))
    if (done.actions?.[0]) go(done.actions[0].to)
  }

  function hear(m: Heard) {
    if (m.type === 'ran' && m.actions[0]) go(m.actions[0].to)
    setTurns((all) => {
      const now = all[all.length - 1], rest = all.slice(0, -1)
      const fresh = !now?.spoken || (m.type === 'you' && !!now.answer && !!now.question)
      const turn: Turn = fresh ? { question: '', spoken: true, by: 'Gemini, by voice' } : now
      const before = fresh ? all : rest
      if (m.type === 'you') return [...before, { ...turn, question: turn.question + m.text }]
      if (m.type === 'agent') return [...before, { ...turn, answer: (turn.answer ?? '') + m.text }]
      if (m.type === 'ran') return [...before, { ...turn, programs: [...(turn.programs ?? []), m.program], actions: m.actions.length ? m.actions : turn.actions, records: m.records.length ? m.records : turn.records }]
      return all
    })
  }

  async function speak() {
    const me = ++wanted.current
    setVoice('starting')
    setNote('')
    try {
      const made = await talk(location.hash, { message: hear, ready: () => wanted.current === me && setVoice('on'), end: (why) => { if (wanted.current === me) { setVoice('off'); setNote(why) } } })
      if (wanted.current === me) line.current = made
      else made.stop() // hung up while the browser was asking for the microphone
    } catch (e) {
      if (wanted.current !== me) return
      setVoice('off')
      setNote((e as Error).name === 'NotAllowedError' ? 'The microphone is not allowed. Allow it in the address bar of your browser, or type.' : 'No microphone was found. You can still type.')
    }
  }
  function hangUp() { wanted.current++; line.current?.stop(); line.current = undefined; setVoice('off') }
  function show() { setGreeted(true); hangUp(); setOpen(false); setTouring(true) }
  function close() { hangUp(); setTouring(false); setOpen(false); opener.current?.focus() }

  return (
    <>
      {touring && <Guide end={landed} />}
      {page === 'dashboard' && !touring && <button ref={opener} className={`caller ${open ? 'away' : ''}`} onClick={() => setOpen(true)} aria-expanded={open} tabIndex={open ? -1 : 0} aria-label="Ask or talk to the drone" title="Ask or talk"><Pet height={66} />{!open && greeted && <span className="label">Ask me</span>}</button>}
      {(page === 'dashboard' || (page === arrived && page !== 'home')) && !open && !touring && !greeted && (
        <div className={`greeting ${page === 'dashboard' ? '' : 'alone'}`} role="status">
          <button className="shut" onClick={() => setGreeted(true)} aria-label="Close this card"><Icon name="close" size={14} /></button>
          <p><b>New here?</b>{page === 'dashboard' ? 'I am your assistant. I can show you everything with my voice, or answer your questions.' : 'Take the tour. The drone shows you everything with its voice.'}</p>
          <div><button className="main" onClick={show}><Icon name="play" size={20} />Take a tour</button>{page === 'dashboard' && <button onClick={() => { setGreeted(true); setOpen(true) }}>Ask me</button>}</div>
        </div>
      )}
      {open && (
        <section className="assistant" role="dialog" aria-label="Assistant" onKeyDown={(e) => e.key === 'Escape' && close()}>
          <header className="bar blue">
            <Pet height={46} busy={busy} />
            {turns.length > 0 && voice === 'off' && !busy && <button onClick={() => { setTurns([]); setNote('') }}>New</button>}
            <button onClick={close} aria-label="Close the assistant"><Icon name="close" size={16} /></button>
          </header>
          <div className="talk" ref={body} aria-live="polite">
            {!turns.length && <div className="hello">
              <p><b>Hi! What would you like?</b>Click one, type, or talk to me.</p>
              <button className="main" onClick={show}><Icon name="play" size={24} />Show me around</button>
              <ul>{IDEAS.map(([icon, idea]) => <li key={idea}><button onClick={() => ask(idea)}><Icon name={icon} size={26} />{idea}</button></li>)}</ul>
            </div>}
            {turns.map((t, i) => <Said key={i} turn={t} />)}
            {note && <p className="note" role="status">{note}</p>}
          </div>
          {voice === 'off' ? (<div className="ask">
            {!busy && turns.length > 0 && <div className="quick">{(QUICK[page] ?? []).map((q) => <button className="chip" key={q} onClick={() => ask(q)}>{q}</button>)}</div>}
            <form onSubmit={(e) => { e.preventDefault(); ask(text) }}>
              <input ref={input} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Ask or give an order" aria-label="Your message" />
              {canTalk && <button type="button" className="mic" disabled={busy} onClick={speak} aria-label="Talk with your voice" title="Talk with your voice"><Icon name="mic" size={26} /></button>}
              <button className="main" disabled={busy || !text.trim()} aria-label="Send"><Icon name="send" size={22} /></button>
            </form></div>
          ) : <Speaking line={line} on={voice === 'on'} stop={hangUp} />}
        </section>
      )}
    </>
  )
}

const Said = ({ turn: t }: { turn: Turn }) => (
  <div className="said">
    {t.question && <p className="mine">{t.spoken && <Icon name="mic" size={18} />}{t.question}</p>}
    {t.error ? <p className="note bad">{t.error}</p> : t.answer === undefined && !t.programs ? <p className="dots" role="status"><i /><i /><i /> {t.spoken ? 'Listening' : 'One moment'}</p> : (
      <div className="its">
        {t.answer && <p>{t.answer}</p>}
        {t.actions?.map((a) => <a className="did" key={a.to} href={a.to} onClick={(e) => { e.preventDefault(); go(a.to) }}><Icon name="check" size={22} />{a.name}</a>)}
        {!!t.records?.length && <Proof records={t.records} />}
        {t.answer && t.by && <By by={t.by} />}
      </div>
    )}
  </div>
)

const Proof = ({ records }: { records: Rec[] }) => (
  <details open={records.length <= 3}><summary>{records.length === 1 ? '1 record proves' : `${records.length} records prove`} this</summary>
    <ul className="proof">{records.map((r) => <li key={r.id}><a href={watch(r.site, r.frame)}><Icon name={r.kind === 'alert' ? 'bell' : r.kind === 'check' ? 'zoom' : 'eye'} size={24} /><span>{r.text}<small>{place(r.zone)}, {clock(r.time)}</small></span></a></li>)}</ul>
  </details>
)

/** Bars that move with the real sound: blue while you speak, orange while the assistant speaks. */
function Speaking({ line, on, stop }: { line: React.RefObject<Line | undefined>; on: boolean; stop: () => void }) {
  const bars = useRef<HTMLSpanElement>(null)
  const [its, setIts] = useState(false)
  useEffect(() => {
    let frame = 0, quiet = 0
    const old = Array(21).fill(0)
    const draw = () => {
      const now = line.current?.level() ?? { mic: 0, voice: 0 }
      quiet = now.voice > 0.03 ? 0 : quiet + 1
      setIts(quiet < 25)
      old.push(Math.max(now.voice, now.mic))
      old.shift()
      bars.current?.querySelectorAll('i').forEach((b, i) => { b.style.transform = `scaleY(${0.12 + old[i] * 0.88})` })
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => cancelAnimationFrame(frame)
  }, [line])
  return (
    <div className={`speaking ${its ? 'its-turn' : ''}`}>
      <span className="bars" ref={bars} aria-hidden="true">{Array.from({ length: 21 }, (_, i) => <i key={i} />)}</span>
      <b role="status">{!on ? 'Starting...' : its ? 'Speaking' : 'Listening'}</b>
      <button onClick={stop}><Icon name="close" size={14} />End</button>
    </div>
  )
}
