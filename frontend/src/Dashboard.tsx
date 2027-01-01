import { useEffect, useRef, useState, type ReactNode } from 'react'
import { clock, day, place, useData, watch } from './api'
import { Icon, type IconName } from './icons'
import { ALERT_ICONS, Bar, State, Tilt } from './parts'
import type { Alert, SourceCard } from './types'
import { useWorld } from './useWorld'

type Point = { id: string; time: string; people: number; vehicles: number }
type Recording = SourceCard & { series: Point[]; summary: string }
type Overview = { frames: number; cases: { harmless: number; real: number; human: number }; alerts: (Alert & { site: string })[]; recordings: Recording[] }

export function Dashboard({ rest: _ }: { rest: string[] }) {
  const { data: d, error } = useData<Overview>('/api/overview')
  const [zone, setZone] = useState('')
  const [charts, setCharts] = useState(false)
  if (!d) return <div className="page"><State error={error} /></div>
  const looks = d.cases.harmless + d.cases.real + d.cases.human
  const shown = d.alerts.filter((a) => !zone || a.zone === zone)
  return (
    <div className="page board">
      <header className="title"><h1>Dashboard</h1><p>What the drones saw, and what needs you. Click an alert to see the moment.</p></header>
      <ul className="kpis">
        <Kpi icon="drone" value={d.frames} name="frames watched" tone="blue"><Pips n={d.recordings.length} label={`${d.recordings.length} recordings`} /></Kpi>
        <Kpi icon="zoom" value={looks} name="second looks" tone="yellow"><Share n={looks - d.cases.human} of={looks} label={`${looks - d.cases.human} solved without a human`} /></Kpi>
        <Kpi icon="check" value={d.cases.harmless} name="judged harmless" tone="green"><Share n={d.cases.harmless} of={looks} label={`${Math.round((100 * d.cases.harmless) / looks)}% of second looks`} /></Kpi>
        <Kpi icon="bell" value={d.alerts.length} name="alerts" tone="red"><Levels alerts={d.alerts} /></Kpi>
      </ul>
      <div className="wide">
        <SiteMap alerts={d.alerts} zone={zone} setZone={setZone} />
        <section className="card queue">
          <Bar icon="bell" title={zone ? `Alerts at ${place(zone)}` : 'Alerts'} tone="red">{zone && <button onClick={() => setZone('')}>Show all</button>}</Bar>
          <ul>
            {shown.map((a) => (
              <li key={a.id}><a href={watch(a.site, a.frame)} className={a.level}><Icon name={ALERT_ICONS[a.rule] ?? 'bell'} size={36} /><span><b>{a.text}</b><small>{a.level}{a.status === 'open' ? '' : `, ${a.status}`}. {a.advice}</small></span></a></li>
            ))}
            {shown.length === 0 && <li className="empty">All calm here.</li>}
          </ul>
        </section>
      </div>
      <section className="tapes">
        <h2>Recordings</h2>
        <ul>{d.recordings.filter((r) => r.image).map((r) => <li key={r.id}><Tilt><a href={watch(r.id)}><img src={r.image!} alt="" /><b>{r.title}</b><span>{r.alerts} alert{r.alerts === 1 ? '' : 's'}</span>{r.summary && <p>{r.summary}</p>}</a></Tilt></li>)}</ul>
      </section>
      <button className="charts-button" aria-expanded={charts} onClick={() => setCharts(!charts)}>{charts ? 'Hide the charts' : 'Show the charts'}</button>
      {charts && <div className="charts tabbed">
        <Traffic recordings={d.recordings.filter((r) => r.kind === 'video')} alerts={d.alerts} />
        <div className="pairs">
          <Outcomes {...d.cases} />
          <Hours alerts={d.alerts} />
        </div>
      </div>}
    </div>
  )
}

const Kpi = ({ icon, value, name, tone, children }: { icon: IconName; value: number; name: string; tone: string; children: ReactNode }) => (
  <li><Tilt className={`kpi ${tone}`}><span className="well"><Icon name={icon} size={50} /></span><b>{value}</b><span>{name}</span><div className="foot">{children}</div></Tilt></li>
)
const Pips = ({ n, label }: { n: number; label: string }) => <><i className="pips">{Array.from({ length: n }, (_, i) => <u key={i} />)}</i><small>{label}</small></>
const Share = ({ n, of, label }: { n: number; of: number; label: string }) => <><i className="share"><u style={{ width: `${(100 * n) / of}%` }} /></i><small>{label}</small></>
const Levels = ({ alerts }: { alerts: Alert[] }) => <><i className="pips">{[...alerts].sort((a, b) => a.level.localeCompare(b.level)).map((a) => <u key={a.id} className={a.level} />)}</i><small>{(['critical', 'high', 'medium'] as const).map((l) => [l, alerts.filter((a) => a.level === l).length]).filter(([, n]) => n).map(([l, n]) => `${n} ${l}`).join(', ')}</small></>

/** The 3D site. A pin stands over every place of the text scenarios. */
function SiteMap({ alerts, zone, setZone }: { alerts: Overview['alerts']; zone: string; setZone: (z: string) => void }) {
  const [canvas, world, failed] = useWorld(true)
  const pins = useRef<HTMLDivElement>(null)
  const here = { main_gate: [7, 5, 18], garage: [15, 7.5, -8], fence: [26, 4.5, 4], storage: [-19, 10.5, 9] } as Record<string, [number, number, number]>
  useEffect(() => {
    world?.onDraw(() => {
      for (const pin of pins.current?.children ?? []) {
        const p = world.place(here[(pin as HTMLElement).dataset.zone!])
        ;(pin as HTMLElement).style.transform = `translate(${p.x * pins.current!.clientWidth}px, ${p.y * pins.current!.clientHeight}px) translate(-50%, -100%)`
      }
    })
  }, [world])
  return (
    <section className="card map">
      <Bar icon="eye" title="The example site" tone="blue"><a className="go" href="#/live"><Icon name="live" size={22} />Watch live</a></Bar>
      <div className="ground">
      {failed ? <img src="/world.jpg" alt="" /> : <canvas ref={canvas} role="img" aria-label="The site in 3D with a drone on patrol" />}
      <div className={failed ? 'pins still' : 'pins'} ref={pins}>
        {Object.keys(here).map((z) => {
          const n = alerts.filter((a) => a.zone === z)
          return <button key={z} data-zone={z} className={n.some((a) => a.level === 'critical') ? 'critical' : n.length ? 'high' : 'calm'} aria-pressed={z === zone} onClick={() => setZone(z === zone ? '' : z)}><Icon name={n.length ? ALERT_ICONS[n[0].rule] ?? 'bell' : 'check'} size={22} />{place(z)}</button>
        })}
      </div>
      <p>Click a place to see its alerts.</p>
      </div>
    </section>
  )
}

/** People and vehicles in each second of a real video, with the moments of the alerts. */
function Traffic({ recordings, alerts }: { recordings: Recording[]; alerts: Overview['alerts'] }) {
  const [id, setId] = useState(recordings[0]?.id)
  const [at, setAt] = useState<number | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(900)
  useEffect(() => {
    const sizes = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    sizes.observe(box.current!)
    return () => sizes.disconnect()
  }, [])
  const s = recordings.find((r) => r.id === id)!.series, H = 250, L = 34, R = width < 600 ? 14 : 92, B = 30, T = 30
  const top = Math.ceil(Math.max(...s.flatMap((p) => [p.people, p.vehicles])) / 20) * 20
  const x = (i: number) => L + (i / (s.length - 1)) * (width - L - R), y = (n: number) => H - B - (n / top) * (H - B - T)
  const line = (k: 'people' | 'vehicles') => s.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[k]).toFixed(1)}`).join('')
  const marks = alerts.filter((a) => a.site === id).map((a) => s.findIndex((p) => p.id === a.frame)), end = s[s.length - 1], p = at === null ? null : s[at]
  const near = Math.abs(y(end.people) - y(end.vehicles)) < 18 ? 9 : 0, up = end.people >= end.vehicles ? -1 : 1
  return (
    <section className="card traffic">
      <Bar icon="chart" title="Who was there, second by second" />
      <div className="tabs">{recordings.map((r) => <button key={r.id} aria-pressed={r.id === id} onClick={() => { setId(r.id); setAt(null) }}>{r.title}</button>)}</div>
      <p className="names"><span className="people">People</span><span className="vehicles">Vehicles</span><span className="mark">Alert</span></p>
      <div className="plot" ref={box}>
        <svg width={width} height={H} role="img" aria-label={`People and vehicles found in each second of ${recordings.find((r) => r.id === id)!.title}`}
          onPointerMove={(e) => setAt(Math.max(0, Math.min(s.length - 1, Math.round(((e.nativeEvent.offsetX - L) / (width - L - R)) * (s.length - 1)))))} onPointerLeave={() => setAt(null)} onClick={() => { if (p) location.hash = watch(id, p.id) }}>
          {[0, top / 2, top].map((n) => <g key={n} className="rule"><path d={`M${L} ${y(n)}H${width - R}`} /><text x={L - 8} y={y(n) + 5} textAnchor="end">{n}</text></g>)}
          {[0, 10, 20, 30].filter((i) => i < s.length).map((i) => <text key={i} x={x(i)} y={H - 8} textAnchor="middle">{i} s</text>)}
          {marks.map((i, n) => <g key={n} className="mark"><path d={`M${x(i)} ${T - 6}V${H - B}`} /><path className="flag" d={`M${x(i)} ${T - 24}h16l-5 7 5 7h-16z`} /></g>)}
          {(['people', 'vehicles'] as const).map((k) => <g key={k} className={k}><path d={line(k)} /><circle cx={x(at ?? s.length - 1)} cy={y((p ?? end)[k])} r="5" /></g>)}
          {width >= 600 && !p && <><text x={x(s.length - 1) + 12} y={y(end.people) + 5 + near * up}>{end.people} people</text><text x={x(s.length - 1) + 12} y={y(end.vehicles) + 5 - near * up}>{end.vehicles} vehicles</text></>}
          {p && <path className="hair" d={`M${x(at!)} ${T}V${H - B}`} />}
        </svg>
        {p && <p className="tip" style={{ left: Math.min(width - 150, Math.max(0, x(at!) + 12)) }}><b>{clock(p.time, true)}</b><span>{p.people} people</span><span>{p.vehicles} vehicles</span></p>}
      </div>
      <details><summary>Show as a table</summary><div className="scroll"><table><thead><tr><th>Time</th><th>People</th><th>Vehicles</th></tr></thead><tbody>{s.map((q) => <tr key={q.id}><th>{clock(q.time, true)}</th><td>{q.people}</td><td>{q.vehicles}</td></tr>)}</tbody></table></div></details>
    </section>
  )
}

function Outcomes({ harmless, real, human }: Overview['cases']) {
  const all = harmless + real + human, parts = [['harmless', harmless, 'Harmless', 'check'], ['real', real, 'Real', 'person'], ['human', human, 'Asked a human', 'ask']] as const
  return (
    <section className="card">
      <Bar icon="zoom" title="How second looks ended" />
      <div className="split" aria-hidden="true">{parts.map(([k, n]) => <i key={k} className={k} style={{ flexGrow: n }} title={`${n} of ${all}`} />)}</div>
      <ul className="ended">{parts.map(([k, n, name, icon]) => <li key={k} className={k}><Icon name={icon} size={34} /><b>{n}</b><span>{name}</span></li>)}</ul>
    </section>
  )
}

/** Alerts on a 24-hour clock line. Night, when more rules apply, is dark. */
function Hours({ alerts }: { alerts: Overview['alerts'] }) {
  const spots = new Map<string, Overview['alerts']>()
  for (const a of alerts) spots.set(a.time.slice(11, 13), [...(spots.get(a.time.slice(11, 13)) ?? []), a])
  return (
    <section className="card">
      <Bar icon="moon" title="When alerts happen" />
      <div className="hours">
        {Array.from({ length: 24 }, (_, h) => {
          const all = spots.get(String(h).padStart(2, '0')) ?? []
          return <div key={h} className={h < 6 || h >= 22 ? 'dark' : ''}>{all.map((a) => <a key={a.id} href={watch(a.site, a.frame)} className={a.level} title={`${day(a.time)}: ${a.text}`} aria-label={a.text} />)}<span>{h % 6 === 0 ? `${h}:00` : ''}</span></div>
        })}
      </div>
      <p className="names"><span className="critical">critical</span><span className="high">high</span><span className="medium">medium</span></p>
    </section>
  )
}
