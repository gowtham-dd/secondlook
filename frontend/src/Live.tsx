import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { clock, percent, place, useData, watch } from './api'
import { Icon, type IconName } from './icons'
import { ALERT_ICONS, Bar } from './parts'
import type { Alert, Frame, LogEvent, Look, SourceCard } from './types'
import { useWorld } from './useWorld'
import type { Flight } from './world'

type Step = { index: number; total: number; frame: Frame; events: LogEvent[]; looks: Look[]; alerts: Alert[]; took: number }
const MOVES: Record<Look['action'], [IconName, string]> = { zoom: ['zoom', 'Zoom in'], fly_closer: ['closer', 'Fly closer'], decide: ['check', 'Decide'], ask_human: ['ask', 'Ask a human'] }

/** The server runs the agent frame by frame and sends each decision when it is made. */
export function Live({ rest: [wanted] }: { rest: string[] }) {
  const videos = (useData<SourceCard[]>('/api/sources').data ?? []).filter((s) => s.kind === 'video')
  const id = wanted || 'patrol'
  const [round, setRound] = useState(0)
  return (
    <div className="page live">
      <header className="title"><h1>Live</h1><p>The agent works right now, one frame at a time. Nothing is decided in advance.</p></header>
      <div className="tabs">
        <button aria-pressed={id === 'patrol'} onClick={() => { location.hash = '/live' }}><Icon name="drone" size={22} />Night patrol in 3D</button>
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
  const looks = steps.reduce((n, s) => n + cases(s.looks).length, 0), alerts = now?.alerts.length ?? 0
  return (
    <>
      <div className="wide">
        <section className="card screen">
          {patrol ? <Site steps={steps} /> : <Picture frame={now?.frame} />}
          <p className={`rec ${state}`}><i />{state === 'on' ? 'LIVE' : state === 'done' ? 'FINISHED' : 'LOST'}</p>
          {now && <dl className="hud">
            <div><dt>Time</dt><dd>{clock(now.frame.time, !patrol)}</dd></div><div><dt>Place</dt><dd>{place(now.frame.zone)}</dd></div>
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

/** The drone flies to the place of each frame, and people, truck and smoke appear as the agent finds them. */
function Site({ steps }: { steps: Step[] }) {
  const [canvas, world, failed] = useWorld(true)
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
    world.fly({ zone: now?.zone ?? 'garage', night: hour >= 22 || hour < 6, there, alarm })
  }, [world, steps])
  return failed ? <img src="/world.jpg" alt="The example site" /> : <canvas ref={canvas} role="img" aria-label="The drone flies over the example site in 3D" />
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
