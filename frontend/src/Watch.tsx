import { useEffect, useRef, useState } from 'react'
import { clock, day, place, useData, watch } from './api'
import { Alerts, By, Log, Looks, Panel, State } from './parts'
import type { Frame, Obj, Source, SourceCard } from './types'

export function Watch({ rest: [id, frame] }: { rest: string[] }) {
  const { data: list, error } = useData<SourceCard[]>('/api/sources')
  if (!list) return <State error={error} />
  const videos = list.filter((s) => s.kind === 'video')
  const texts = list.filter((s) => s.kind === 'text')
  const current = list.find((s) => s.id === id) ?? videos[0] ?? list[0]
  return (
    <>
      <h1>What did the drone see?</h1>
      <p className="lead">Pick a recording. The agent watches it, looks again when something is unclear, and alerts only when it matters.</p>
      <div className="pickers">
        <Picker title="Real drone video" list={videos} current={current.id} />
        <Picker title="Test scenarios in text" list={texts} current={current.id} />
      </div>
      <Recording key={current.id} id={current.id} wanted={frame} />
    </>
  )
}

const Picker = ({ title, list, current }: { title: string; list: SourceCard[]; current: string }) => list.length === 0 ? null : (
  <div className="picker"><h2>{title}</h2><ul>
    {list.map((s) => (
      <li key={s.id}><a href={watch(s.id)} aria-current={s.id === current ? 'true' : undefined}>{s.title}
        <span className={s.alerts ? 'count' : 'count none'}>{s.alerts ? `${s.alerts} alert${s.alerts > 1 ? 's' : ''}` : 'calm'}</span></a></li>
    ))}
  </ul></div>
)

function Recording({ id, wanted }: { id: string; wanted?: string }) {
  const { data: source, error } = useData<Source>(`/api/sources/${id}`)
  const [index, setIndex] = useState(0)
  const stage = useRef<HTMLDivElement>(null)
  const [jump, setJump] = useState(0)
  const select = (i: number) => { setIndex(i); setJump((n) => n + 1) }
  useEffect(() => {
    const i = source?.frames.findIndex((f) => f.id === wanted) ?? -1
    if (i >= 0) select(i)
  }, [source, wanted])
  if (!source) return <State error={error} />
  const frame = source.frames[index]
  const go = (f: string) => {
    select(Math.max(0, source.frames.findIndex((x) => x.id === f)))
    stage.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })
  }
  const caption = source.captions[frame.id]
  return (
    <>
      <section className="summary"><h2>In one sentence</h2><p>{source.summary.text}</p><By by={source.summary.by} /></section>
      <div className="grid">
        <div className="stage" ref={stage}>
          {source.video ? <Video src={source.video} frames={source.frames} index={index} jump={jump} onIndex={setIndex} /> : <TextFrame frame={frame} />}
          <Timeline source={source} index={index} select={select} />
          {source.video && <div className="describe"><p>{caption?.text ?? frame.description}</p>{caption?.concern && <p><b>To check:</b> {caption.concern}</p>}<By by={caption?.by ?? 'detector'} /></div>}
          <p className="hint">Telemetry (simulated)</p>
          <dl className="telemetry">
            {[['Time', clock(frame.time, true)], ['Date', day(frame.time)], ['Place', place(frame.zone)], ['Altitude', `${Math.round(frame.altitude)} m`], ['Battery', `${Math.round(frame.battery)}%`], ['Position', `${Math.round(frame.x)}, ${Math.round(frame.y)} m`]]
              .map(([k, v]) => <div key={k} className={k === 'Battery' && frame.battery <= 30 ? 'low' : ''}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        </div>
        <Panel title="Alerts" className="side"><Alerts alerts={source.alerts} go={go} /></Panel>
      </div>
      <div className="two">
        <Panel title="Second looks" hint="When a sighting is unclear and would matter, the agent checks before it alerts."><Looks looks={source.looks} go={go} /></Panel>
        <Panel title="Log" hint="Everything that was seen. Click a line to jump to it."><Log events={source.events} go={go} /></Panel>
      </div>
    </>
  )
}

const TextFrame = ({ frame }: { frame: Frame }) => (
  <div className="textframe"><span>Frame at {clock(frame.time)}</span><p>{frame.description}</p></div>
)

const color = (o: Obj) => o.type === 'crowd' ? 'none' : o.belief < 0.6 ? 'unsure' : o.type === 'person' ? 'person' : 'vehicle'

function Video({ src, frames, index, jump, onIndex }: { src: string; frames: Frame[]; index: number; jump: number; onIndex: (i: number) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [boxes, setBoxes] = useState(true)
  useEffect(() => {
    const v = video.current
    if (!v || !jump) return
    v.pause()
    v.currentTime = (frames[index].second ?? 0) + 0.01
    // Only a click moves the video. While it plays, the video moves the index
  }, [jump])
  const moved = () => {
    const t = video.current!.currentTime
    const i = frames.findLastIndex((f) => (f.second ?? 0) <= t + 0.05)
    if (i >= 0 && i !== index) onIndex(i)
  }
  return (
    <>
      <div className="video">
        <video ref={video} src={src} controls muted playsInline preload="auto" onTimeUpdate={moved} aria-label="Drone video" />
        {boxes && (
          <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
            {frames[index].objects.map((o, i) => o.box && <rect key={i} className={color(o)} x={o.box[0]} y={o.box[1]} width={o.box[2] - o.box[0]} height={o.box[3] - o.box[1]} />)}
          </svg>
        )}
      </div>
      <p className="legend">
        <label><input type="checkbox" checked={boxes} onChange={(e) => setBoxes(e.target.checked)} /> Show what the agent found</label>
        <span className="person">Person</span><span className="vehicle">Vehicle</span><span className="unsure">Unsure</span><small>Boxes update once a second</small>
      </p>
    </>
  )
}

function Timeline({ source, index, select }: { source: Source; index: number; select: (i: number) => void }) {
  const marks = new Map<string, string>()
  for (const l of source.looks) marks.set(l.frame, 'look')
  for (const a of source.alerts) marks.set(a.frame, 'alert')
  return (
    <div className="timeline">
      <button onClick={() => select(index - 1)} disabled={index === 0} aria-label="Previous frame">◀</button>
      <ol>
        {source.frames.map((f, i) => (
          <li key={f.id}><button className={marks.get(f.id)} aria-current={i === index ? 'step' : undefined} onClick={() => select(i)}
            title={`${clock(f.time, true)}${marks.has(f.id) ? `, ${marks.get(f.id) === 'alert' ? 'alert' : 'second look'}` : ''}`} aria-label={`Frame at ${clock(f.time, true)}`} /></li>
        ))}
      </ol>
      <button onClick={() => select(index + 1)} disabled={index === source.frames.length - 1} aria-label="Next frame">▶</button>
    </div>
  )
}
