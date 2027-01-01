import { useEffect, useMemo, useState } from 'react'
import { call, clock, percent, place } from './api'
import { Icon } from './icons'
import { ALERT_ICONS, Bar, State } from './parts'
import type { Alert, Look } from './types'

type Track = [time: string, zone: string, battery: number]
type Unit = { id: string; track: Track[] }
type Item = Alert & { site: string; why: string; quiet: boolean; marked: boolean | null; sees: string; looks: Look[] }
type Room = { sites: { id: string; name: string; drones: Unit[] }[]; queue: Item[]; frames: number; seconds: number; looks: number }
type Mark = { alert: number; real: boolean }

const START = 22 * 60, LENGTH = 4 * 60
const at = (minute: number) => `${String(Math.floor(minute / 60) % 24).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
const minutes = (time: string) => { const m = +time.slice(0, 2) * 60 + +time.slice(3, 5); return (m < START ? m + 24 * 60 : m) - START }
const SPOTS: Record<string, [number, number]> = { main_gate: [56, 84], garage: [80, 26], fence: [92, 62], storage: [18, 66] }
const KEY = 'secondlook-marks'
const saved = (): Mark[] => { try { const all = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(all) ? all.filter((m) => Number.isInteger(m?.alert) && typeof m.real === 'boolean').slice(0, 200) : [] } catch { return [] } }

/** Many sites on one screen. The marks stay in this browser and change only the order of the list. */
export function Control({ rest: _ }: { rest: string[] }) {
  const [marks, setMarks] = useState(saved)
  const [room, setRoom] = useState<Room>()
  const [error, setError] = useState('')
  const [now, setNow] = useState(LENGTH)
  const [playing, setPlaying] = useState(false)
  const [site, setSite] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(marks)) } catch { /* a private window keeps nothing */ }
    let current = true
    call<Room>('/api/control', { marks }).then((r) => { if (current) { setRoom(r); setError('') } }, (e: Error) => current && setError(e.message))
    return () => { current = false }
  }, [marks])
  useEffect(() => {
    if (!playing) return
    const beat = setInterval(() => setNow((n) => { if (n + 3 >= LENGTH) setPlaying(false); return Math.min(LENGTH, n + 3) }), 260)
    return () => clearInterval(beat)
  }, [playing])
  const told = useMemo(() => room?.queue.filter((a) => minutes(clock(a.time)) <= now) ?? [], [room, now])
  if (!room) return <div className="page"><State error={error} /></div>

  const names = new Map(room.sites.map((s) => [s.id, s.name]))
  const waiting = told.filter((a) => a.marked === null && !a.quiet), here = (a: Item) => !site || a.site === site
  const quiet = told.filter((a) => a.marked === null && a.quiet && here(a)), done = told.filter((a) => a.marked !== null && here(a)), shown = waiting.filter(here)
  const drones = room.sites.reduce((n, s) => n + s.drones.length, 0)
  const mark = (alert: number, real: boolean | null) => { setMarks([...marks.filter((m) => m.alert !== alert), ...(real === null ? [] : [{ alert, real }])]); setOpen(null) }
  const row = (a: Item) => <Row key={a.id} a={a} name={names.get(a.site)!} open={open === a.id} toggle={() => setOpen(open === a.id ? null : a.id)} mark={(real) => mark(a.id, real)} />
  return (
    <div className="page board control">
      <header className="title"><h1>Control room</h1><p>One guard, {room.sites.length} sites, {drones} drones. The night is made up, and the agent really worked through it.</p></header>
      <section className="card nightbar">
        <button className="main" onClick={() => { if (now >= LENGTH) setNow(0); setPlaying(!playing) }}><Icon name={playing ? 'clock' : 'play'} size={24} />{playing ? 'Pause' : now >= LENGTH ? 'Play the night' : 'Go on'}</button>
        <b className="hour">{at(START + now)}</b>
        <input type="range" min={0} max={LENGTH} value={now} aria-label="Time of the night" aria-valuetext={at(START + now)} onChange={(e) => { setPlaying(false); setNow(+e.target.value) }} />
        <p><b>{waiting.length}</b> waiting, <b>{done.length}</b> done</p>
      </section>
      {error && <p className="note bad" role="alert">{error}</p>}
      <div className="wide">
        <section className="card sites">
          <Bar icon="eye" title="All sites" tone="blue">{site && <button onClick={() => setSite('')}>Show all</button>}</Bar>
          <ul>{room.sites.map((s) => <Tile key={s.id} name={s.name} drones={s.drones} now={now} alerts={waiting.filter((a) => a.site === s.id)} on={site === s.id} pick={() => setSite(site === s.id ? '' : s.id)} />)}</ul>
          <p className="ends">The agent handled {room.frames} reports of this night in {room.seconds.toFixed(1)} seconds, on one processor.</p>
        </section>
        <section className="card line">
          <Bar icon="bell" title={site ? names.get(site)! : 'Look at this first'} tone="red" />
          <ol>{shown.map(row)}{!shown.length && <li className="empty">Nothing is waiting.</li>}</ol>
          {quiet.length > 0 && <details><summary>{quiet.length} probably harmless, moved down by your marks</summary><ol>{quiet.map(row)}</ol></details>}
          {done.length > 0 && <details><summary>{done.length} done</summary><ol>{done.map(row)}</ol></details>}
          {marks.length > 0 && <button className="link" onClick={() => setMarks([])}>Forget all my marks</button>}
        </section>
      </div>
      <section className="card teach">
        <Bar icon="memory" title="What your marks teach" tone="green" />
        <ol><li><Icon name="bell" size={44} /><p><b>One false alarm</b>The next one of this kind at this place comes after the others. For people, only the same description counts.</p></li><li><Icon name="moon" size={44} /><p><b>Two false alarms</b>It waits in a folded list. It is never deleted.</p></li><li><Icon name="fire" size={44} /><p><b>Critical</b>Fire, weapons, break-ins and injuries always stay on top, whatever you mark.</p></li></ol>
      </section>
    </div>
  )
}

/** One site as a small map. Each dot is a drone at its last report. */
function Tile({ name, drones, now, alerts, on, pick }: { name: string; drones: Unit[]; now: number; alerts: Item[]; on: boolean; pick: () => void }) {
  const worst = (['critical', 'high', 'medium'] as const).find((l) => alerts.some((a) => a.level === l))
  const units = drones.map((d) => ({ id: d.id, last: [...d.track].reverse().find(([t]) => minutes(t) <= now) ?? d.track[0] }))
  return (
    <li><button className={`site ${worst ?? 'calm'}`} aria-pressed={on} onClick={pick}>
      <span className="plan" aria-hidden="true">
        <i className="hall" /><i className="shed" /><i className="road" />
        {[...new Set(alerts.map((a) => a.zone))].map((z) => <i key={z} className="hit" style={{ left: `${SPOTS[z][0]}%`, top: `${SPOTS[z][1]}%` }} />)}
        {units.map(({ id, last }, n) => <i key={id} className="dot" style={{ left: `${SPOTS[last[1]][0] + n * 7 - 7}%`, top: `${SPOTS[last[1]][1] - 12}%` }}><Icon name="drone" size={22} /></i>)}
      </span>
      <b>{name}</b>
      <span className="state">{worst ? `${alerts.length} waiting` : 'calm'}<small>{drones.length} drone{drones.length > 1 ? 's' : ''}, lowest {Math.min(...units.map((u) => u.last[2]))}%</small></span>
    </button></li>
  )
}

function Row({ a, name, open, toggle, mark }: { a: Item; name: string; open: boolean; toggle: () => void; mark: (real: boolean | null) => void }) {
  return (
    <li className={`${a.level} ${a.marked === null ? '' : 'done'}`}>
      <button className="head-line" aria-expanded={open} onClick={toggle}><Icon name={ALERT_ICONS[a.rule] ?? 'bell'} size={40} /><span><b>{a.text}</b><small>{name}, {a.level}{a.status === 'needs a human' ? ', needs your eyes' : ''}</small></span></button>
      {open && <div className="more-about">
        <p>{a.drone} saw: "{a.sees}"</p>
        {a.looks.filter((l) => l.seen).map((l, i) => <p key={i}><Icon name={l.action === 'zoom' ? 'zoom' : 'closer'} size={24} />{l.drone} {l.action === 'zoom' ? 'zoomed in' : 'flew closer'}: {l.seen}. {percent(l.before)} → {percent(l.after)} sure.</p>)}
        <p><b>What to do:</b> {a.advice}</p>
        <p className="why">Why here in the list? {a.why}</p>
      </div>}
      <p className="marks">{a.marked === null ? <><button onClick={() => mark(true)}>Real</button><button onClick={() => mark(false)}>False alarm</button></> : <><span>{a.marked ? 'You marked it as real' : 'You marked it as a false alarm'} at {place(a.zone)}.</span><button className="link" onClick={() => mark(null)}>Undo</button></>}</p>
    </li>
  )
}
