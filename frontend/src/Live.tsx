import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { clock, percent, place, useData, watch } from './api'
import { Icon, type IconName } from './icons'
import { ALERT_ICONS, Bar } from './parts'
import type { Alert, Frame, LogEvent, Look, Option, SourceCard } from './types'
import { useWorld } from './useWorld'
import type { Flight } from './world'

type Step = { index: number; total: number; frame: Frame; events: LogEvent[]; looks: Look[]; alerts: Alert[]; took: number }
const MOVES: Record<Look['action'], [IconName, string]> = { zoom: ['zoom', 'Zoom in'], fly_closer: ['closer', 'Fly closer'], compare: ['zoom', 'Compare moments'], decide: ['check', 'Decide'], ask_human: ['ask', 'Ask a human'] }

/** The server runs the agent frame by frame and sends each decision when it is made. */
export function Live({ rest: [wanted] }: { rest: string[] }) {
  const videos = (useData<SourceCard[]>('/api/sources').data ?? []).filter((s) => s.kind === 'video')
  const id = wanted || 'patrol'
  const [round, setRound] = useState(0)
  return (
    <div className="page live">
      <header className="title"><h1>Live</h1><p>One agent leads three drones, one frame at a time. Nothing is decided in advance.</p></header>
      <div className="tabs">
        <button aria-pressed={id === 'patrol'} onClick={() => { location.hash = '/live' }}><Icon name="drone" size={22} />Night patrol, three drones</button>
        {videos.map((v) => <button key={v.id} aria-pressed={id === v.id} onClick={() => { location.hash = `/live/${v.id}` }}><Icon name="play" size={22} />{v.title}</button>)}
      </div>
      <Run key={id + round} id={id} again={() => setRound(round + 1)} />
    </div>
  )
}

function Run({ id, again }: { id: string; again: () => void }) {
  const [steps, setSteps] = useState<Step[]>([])
  const [state, setState] = useState<'on' | 'done' | 'lost'>('on')
  useEffect(() => {
    const line = new EventSource(`/api/live/${id}`)
    line.onmessage = (e) => setSteps((all) => [...all, JSON.parse(e.data) as Step])
    line.addEventListener('end', () => { setState('done'); line.close() })
    line.onerror = () => { setState('lost'); line.close() }
    return () => line.close()
  }, [id])
  const now = steps[steps.length - 1], patrol = id === 'patrol'
  const feed = steps.flatMap((s, i) => {
    const old = new Set(i ? steps[i - 1].alerts.map((a) => a.id + a.status) : [])
    return [...s.events.map((e) => ({ key: `e${e.id}`, at: e.time, kind: 'log' as const, event: e })), ...cases(s.looks).map((c) => ({ key: `l${c[0].id}`, at: s.frame.time, kind: 'look' as const, looks: c })),
      ...s.alerts.filter((a) => !old.has(a.id + a.status)).map((a) => ({ key: `a${a.id}${a.status}`, at: a.time, kind: 'alert' as const, alert: a }))]
  }).reverse()
  const fleet = useMemo(() => crew(steps), [steps])
  const looks = steps.reduce((n, s) => n + cases(s.looks).length, 0), alerts = now?.alerts.length ?? 0
  return (
    <>
      <div className="wide">
        <section className="card screen">
          {patrol ? <Site steps={steps} fleet={fleet} /> : <Picture frame={now?.frame} />}
          <p className={`rec ${state}`}><i />{state === 'on' ? 'LIVE' : state === 'done' ? 'FINISHED' : 'LOST'}</p>
          {now && <dl className="hud">
            {patrol && <div><dt>Drone</dt><dd>{now.frame.drone}</dd></div>}<div><dt>Time</dt><dd>{clock(now.frame.time, !patrol)}</dd></div><div><dt>Place</dt><dd>{place(now.frame.zone)}</dd></div>
            <div><dt>Height</dt><dd>{Math.round(now.frame.altitude)} m</dd></div>
            <div className={now.frame.battery <= 30 ? 'low' : ''}><dt>Battery</dt><dd><i className="cell"><u style={{ width: percent(now.frame.battery / 100) }} /></i>{Math.round(now.frame.battery)}%</dd></div>
          </dl>}
          {now && <Thought step={now} key={now.index} />}
          {state !== 'on' && <div className="over"><p><b>{state === 'done' ? 'Patrol finished' : 'The connection was lost'}</b>{state === 'done' && `${looks} second looks, ${alerts} alert${alerts === 1 ? '' : 's'}`}</p><button className="main" onClick={again}>Start again</button></div>}
        </section>
        <section className="card feed">
          <Bar icon="note" title="What the agent does" />
          <ul aria-live="polite">
            {feed.map((f) => (
              <li key={f.key} className={f.kind}>
                {f.kind === 'log' ? <><Icon name="eye" size={28} /><p>{f.event.text}</p></>
                  : f.kind === 'alert' ? <><Icon name={ALERT_ICONS[f.alert.rule] ?? 'bell'} size={34} /><p><b>{f.alert.text}</b><small>{f.alert.advice}</small></p></>
                    : <><Icon name="zoom" size={28} /><Case looks={f.looks} /></>}
              </li>
            ))}
            {!feed.length && <li className="log"><Icon name="drone" size={28} /><p>{state === 'on' ? 'Taking off...' : 'Nothing happened.'}</p></li>}
          </ul>
        </section>
      </div>
      {patrol && <Fleet fleet={fleet} active={now?.frame.drone} last={[...steps].reverse().flatMap((s) => s.looks).find((l) => l.action === 'fly_closer' && l.options)} />}
      <ol className="track" aria-label="Frames">
        {Array.from({ length: now?.total ?? 12 }, (_, i) => { const s = steps[i]; return <li key={i} className={!s ? '' : s.alerts.length > (steps[i - 1]?.alerts.length ?? 0) ? 'hot' : s.looks.length ? 'look' : 'seen'} /> })}
      </ol>
      <p className="names"><span className="seen">calm</span><span className="look">second look</span><span className="hot">alert</span>{now && <span className="none">This frame took the agent {now.took} ms{patrol ? '' : '. Objects were detected earlier, on a laptop'}</span>}
        {!patrol && <a href={watch(id)}>Open the full replay</a>}</p>
    </>
  )
}

const cases = (looks: Look[]) => looks.reduce<Look[][]>((all, l) => (l.step === 1 ? all.push([l]) : all[all.length - 1]?.push(l), all), [])

const Case = ({ looks }: { looks: Look[] }) => {
  const last = looks[looks.length - 1]
  return <p>{looks.filter((l) => l.seen).map((l) => <span key={l.id}>{MOVES[l.action][1]}: {l.seen}. </span>)}<b className={last.action === 'ask_human' ? 'ask' : last.after >= 0.6 ? 'real' : 'calm'}>{last.action === 'ask_human' ? 'Still unclear, a human is asked.' : last.after >= 0.6 ? 'It is real.' : 'Harmless, no alert.'}</b></p>
}

/** What the drone sees now, and what the agent does about it, one step after the other. */
function Thought({ step }: { step: Step }) {
  const looks = cases(step.looks)[0]
  return (
    <div className="thought">
      <p>{step.frame.description || 'Nothing in view'}</p>
      {looks && <ul>{looks.map((l, i) => <li key={l.id} style={{ '--i': i } as CSSProperties}><Icon name={MOVES[l.action][0]} size={26} /><b>{MOVES[l.action][1]}</b><span>{percent(l.before)}{l.seen ? ` → ${percent(l.after)}` : ''} sure</span></li>)}</ul>}
    </div>
  )
}

type Unit = { id: string; zone: string; battery: number; job: string }

/** The drone that acts now: the one that was sent, or else the one that reports. */
const lead = (steps: Step[]) => { const s = steps[steps.length - 1]; return s?.looks.find((l) => l.action === 'fly_closer')?.drone ?? s?.frame.drone ?? 'D1' }

/** Where every drone is now and what it does. */
function crew(steps: Step[]): Unit[] {
  const all: Record<string, Unit> = { D1: { id: 'D1', zone: 'garage', battery: 66, job: 'Ready' }, D2: { id: 'D2', zone: 'main_gate', battery: 95, job: 'Ready' }, D3: { id: 'D3', zone: 'storage', battery: 84, job: 'Ready' } }
  steps.forEach(({ frame, looks, alerts }, i) => {
    const fire = alerts.some((a) => a.level === 'critical' && a.drone === frame.drone && a.zone === frame.zone && a.last_time === frame.time)
    all[frame.drone] = { id: frame.drone, zone: frame.zone, battery: frame.battery, job: fire ? 'Watching the danger' : 'On patrol' }
    for (const l of looks) if (l.action === 'fly_closer' && l.drone !== frame.drone && all[l.drone]) {
      const o = (JSON.parse(l.options ?? '[]') as Option[]).find((x) => x.drone === l.drone)
      all[l.drone] = { id: l.drone, zone: l.zone, battery: o?.battery ?? all[l.drone].battery, job: i === steps.length - 1 ? 'Flying closer' : 'On patrol' }
    }
  })
  return Object.values(all)
}

/** The crew at a glance, and the last time one of them was sent: who was asked, who was blocked and why. */
const Fleet = ({ fleet, active, last }: { fleet: Unit[]; active?: string; last?: Look }) => (
  <section className="card crew">
    <Bar icon="drone" title="The crew" tone="blue" />
    <ul>
      {fleet.map((d) => <li key={d.id} className={d.id === active ? 'on' : ''}><Icon name="drone" size={48} /><b>{d.id}</b><span>{place(d.zone)}</span><i className={d.battery <= 30 ? 'cell low' : 'cell'}><u style={{ width: percent(d.battery / 100) }} /></i><small>{Math.round(d.battery)}%, {d.job.toLowerCase()}</small></li>)}
    </ul>
    {last ? <div className="sent"><h3>Who should fly closer to the {place(last.zone)}?</h3><ul>{(JSON.parse(last.options!) as Option[]).map((o) => <li key={o.drone} className={o.drone === last.drone ? 'goes' : 'stays'}><Icon name={o.drone === last.drone ? 'check' : o.blocked ? 'lock' : 'clock'} size={30} /><b>{o.drone}</b><span>{o.metres ? `${o.metres} m away, ${o.seconds} s` : 'already there'}. {o.drone === last.drone ? 'Sent.' : o.blocked ? `Blocked: ${o.blocked}.` : 'Another one is better.'}</span></li>)}</ul></div>
      : <p className="hint">When a zoom is not enough, one drone is sent closer. Here you will see who and why.</p>}
  </section>
)

/** The drones fly to the place of each frame, and people, truck and smoke appear as the agent finds them. */
function Site({ steps, fleet }: { steps: Step[]; fleet: Unit[] }) {
  const [canvas, world, failed] = useWorld(true)
  const tags = useRef<HTMLDivElement>(null)
  useEffect(() => {
    world?.onDraw(() => world.drones().forEach((at, i) => {
      const tag = tags.current?.children[i] as HTMLElement | undefined, p = world.place(at)
      if (tag) tag.style.transform = `translate(${p.x * tags.current!.clientWidth}px, ${p.y * tags.current!.clientHeight}px) translate(-50%, -100%)`
    }))
  }, [world])
  useEffect(() => {
    if (!world) return
    const there: Flight['there'] = { truck: false, visitor: false, intruder: false, guard: false, smoke: false }
    let alarm: string | null = null
    for (const { frame, alerts } of steps) {
      const told = alerts.some((a) => a.frame === frame.id), sure = frame.objects.filter((o) => o.belief >= 0.6 || told)
      const has = (type: string, guard = false) => sure.some((o) => o.type === type && o.name.startsWith('Security') === guard)
      if (frame.zone === 'garage') there.truck = has('truck')
      if (frame.zone === 'main_gate') there.visitor = has('person')
      if (frame.zone === 'storage') there.smoke = has('fire')
      if (frame.zone === 'fence') { there.intruder = has('person'); there.guard = has('person', true) }
      alarm = told ? frame.zone : null
    }
    const now = steps[steps.length - 1]?.frame, hour = now ? +now.time.slice(11, 13) : 12
    world.fly({ drones: fleet.map(({ id, zone }) => ({ id, zone })), active: Math.max(0, fleet.findIndex((d) => d.id === lead(steps))), night: hour >= 22 || hour < 6, there, alarm })
  }, [world, steps, fleet])
  return failed ? <img src="/world.jpg" alt="The example site" /> : <><canvas ref={canvas} role="img" aria-label="Three drones fly over the example site in 3D" /><div className="callsigns" ref={tags} aria-hidden="true">{fleet.map((d) => <b key={d.id} className={d.id === lead(steps) ? 'on' : ''}>{d.id}</b>)}</div></>
}

function Picture({ frame }: { frame?: Frame }) {
  const last = useRef<Frame>(undefined)
  if (frame) last.current = frame
  const f = last.current
  return f?.image ? (
    <div className="picture"><img src={f.image} alt="What the drone sees" />
      <svg viewBox="0 0 16 9" preserveAspectRatio="xMidYMid slice" aria-hidden="true">{f.objects.map((o) => o.box && <rect key={o.name} className={o.type === 'crowd' ? 'none' : o.belief < 0.6 ? 'unsure' : o.type === 'person' ? 'person' : 'vehicle'} x={o.box[0] * 16} y={o.box[1] * 9} width={(o.box[2] - o.box[0]) * 16} height={(o.box[3] - o.box[1]) * 9} />)}</svg>
    </div>
  ) : <div className="picture" />
}
