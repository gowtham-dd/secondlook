import { useEffect, useRef, useState } from 'react'
import { call, place } from './api'
import { Icon } from './icons'
import { Alerts, Bar, Head, Log, Looks, Panel } from './parts'
import { codes, forServer, load } from './mySite'
import { SecondLook } from './SecondLook'
import type { Report } from './types'

type Row = { time: string; zone: string; description: string; clear: boolean; closer: string; battery: number; drone: string }
const row = (time: string, zone: string, description: string, more: Partial<Row> = {}): Row => ({ time, zone, description, clear: true, closer: 'real', battery: 80, drone: 'D1', ...more })
const EXAMPLES: [string, Row[]][] = [
  ['Midnight visitor', [row('23:58', 'main_gate', 'A person in dark clothing at the gate', { clear: false }), row('23:59', 'main_gate', 'A person in dark clothing at the gate'), row('00:00', 'main_gate', 'A person in dark clothing at the gate')]],
  ['Only a shadow', [row('16:30', 'fence', 'Maybe a person at the fence', { clear: false, closer: 'harmless' })]],
  ['Low battery', [row('18:00', 'fence', 'Maybe a person at the fence', { clear: false, closer: 'still unclear', battery: 20 })]],
  ['Smoke', [row('14:10', 'storage', 'Smoke behind the storage hall')]],
  ['In other words', [row('02:10', 'garage', 'He put a crowbar behind the side door and leans on it with all his weight')]],
  ['Only a poster', [row('15:00', 'main_gate', 'New film poster on the wall, the actor points a pistol at the viewer')]],
  ['Three drones', [row('23:10', 'main_gate', 'Empty gate, all quiet', { drone: 'D2', battery: 90 }), row('23:11', 'storage', 'Smoke between the pallets', { drone: 'D3', battery: 85 }), row('23:12', 'fence', 'Maybe a person at the fence', { clear: false, battery: 20, closer: 'real from close up' })]],
  ['Late van', [row('23:10', 'garage', 'White van drives in')]],
]
const PLACES = ['main_gate', 'garage', 'fence', 'storage']

/** The assistant can open this page with frames in the address. Anything else gives no frames. */
function sent(text = ''): Row[] {
  try {
    const all = JSON.parse(text)
    return Array.isArray(all) ? all.slice(0, 12).filter((r) => typeof r?.time === 'string' && typeof r.zone === 'string' && typeof r.description === 'string').map((r) => row(r.time, r.zone, r.description, { clear: r.clear !== false, closer: String(r.closer ?? 'real'), battery: Number(r.battery ?? 80), drone: String(r.drone ?? 'D1') })) : []
  } catch { return [] }
}

export function TryIt({ rest: [asked] }: { rest: string[] }) {
  const [rows, setRows] = useState(() => { const given = sent(asked); return given.length ? given : EXAMPLES[0][1] })
  useEffect(() => { if (sent(asked).length) run() }, [])
  const [report, setReport] = useState<Report>()
  const result = useRef<HTMLParagraphElement>(null)
  useEffect(() => { if (report) result.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }) }, [report])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [own] = useState(load), [mine, setMine] = useState(false)
  const places: [string, string][] = mine && own ? own.areas.map((a) => [codes(own.areas).get(a.id)!, a.name]) : PLACES.map((p) => [p, place(p) + (p === 'fence' || p === 'storage' ? ' (restricted)' : '')])
  const swap = (on: boolean) => { setMine(on); setReport(undefined); setRows([{ ...rows[0], zone: on ? [...codes(own!.areas).values()][0] : 'fence' }]) }
  const change = (i: number, more: Partial<Row>) => setRows(rows.map((r, n) => (n === i ? { ...r, ...more } : r)))

  async function run() {
    setBusy(true)
    setError('')
    await call<Report>('/api/try', { frames: rows, ...(mine && own ? { site: forServer(own) } : {}) }).then(setReport, (e: Error) => { setReport(undefined); setError(e.message) })
    setBusy(false)
  }

  return (
    <>
      <Head title="Test the agent" lead="Write what the drone sees, and the agent handles it live. Nothing you write is kept." icon="chip" />
      <div className="chips">{EXAMPLES.map(([name, r]) => <button key={name} aria-pressed={rows === r} onClick={() => { setMine(false); setRows(r); setReport(undefined) }}>{name}</button>)}</div>
      <form className="panel" onSubmit={(e) => { e.preventDefault(); run() }}>
        <Bar icon="drone" title="What the drone sees" />
        {!!own?.areas.length && <label className="minebox"><input type="checkbox" checked={mine} onChange={(e) => swap(e.target.checked)} />Use my own site and its rules</label>}
        <ol className="rows">
          {rows.map((r, i) => (
            <li key={i}>
              <label>Drone<select value={r.drone} onChange={(e) => change(i, { drone: e.target.value })}>{['D1', 'D2', 'D3'].map((d) => <option key={d}>{d}</option>)}</select></label>
              <label>Time<input type="time" required value={r.time} onChange={(e) => change(i, { time: e.target.value })} /></label>
              <label>Place<select value={r.zone} onChange={(e) => change(i, { zone: e.target.value })}>{places.map(([p, name]) => <option key={p} value={p}>{name}</option>)}</select></label>
              <label className="grow">What the drone sees<input required minLength={3} maxLength={200} value={r.description} onChange={(e) => change(i, { description: e.target.value })} /></label>
              <label>Battery %<input type="number" required min={0} max={100} value={r.battery} onChange={(e) => change(i, { battery: Number(e.target.value) })} /></label>
              <label>First view<select value={r.clear ? 'clear' : 'unclear'} onChange={(e) => change(i, { clear: e.target.value === 'clear' })}><option value="clear">clear</option><option value="unclear">unclear</option></select></label>
              {!r.clear && <label>A closer look shows<select value={r.closer} onChange={(e) => change(i, { closer: e.target.value })}><option value="real">it is real</option><option value="harmless">only a shadow</option><option value="still unclear">still unclear</option><option value="real from close up">real, but only from close up</option></select></label>}
              {rows.length > 1 && <button type="button" className="link" onClick={() => setRows(rows.filter((_, n) => n !== i))}>Remove</button>}
            </li>
          ))}
        </ol>
        <p className="actions">
          <button className="main" disabled={busy}>{busy ? 'Running...' : 'Run the agent'}</button>
          {rows.length < 12 && <button type="button" onClick={() => setRows([...rows, { ...rows[rows.length - 1] }])}>Add a frame</button>}
        </p>
      </form>
      {error && <p className="note bad" role="alert">{error}</p>}
      {report && (
        <>
        <p className="note reader" ref={result}><Icon name="eye" size={30} /><span><b>{report.read_by === 'word list' ? 'Read with the word list, because no AI answered. It understands less.' : `Read by ${report.read_by}.`}</b> Fixed rules decided what to do.</span></p>
        <div className="three" aria-live="polite">
          {report.events.length + report.alerts.length === 0 && <p className="note across">Nothing here needs a log entry or an alert.</p>}
          <Panel icon="bell" title="Alerts"><Alerts alerts={report.alerts} /></Panel>
          <Panel icon="zoom" title="Second looks"><Looks looks={report.looks} /></Panel>
          <Panel icon="note" title="Log"><Log events={report.events} /></Panel>
        </div>
        </>
      )}
      <SecondLook />
    </>
  )
}
