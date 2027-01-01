import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { percent, useData } from './api'
import { Icon, type IconName } from './icons'
import { Bar } from './parts'
import type { Source } from './types'

/** Three real cases. Each is found by the picture that was kept of it. */
const CASES: { id: string; name: string; icon: IconName; video: string; picture: string; who: string; end: string; real: boolean }[] = [
  { id: 'person', name: 'A real person', icon: 'person', video: 'people_on_road', picture: '03_person_23', who: 'Person 23', end: 'It is a person, on a road that is closed. The guard gets an alert.', real: true },
  { id: 'bin', name: 'Only a trash can', icon: 'vent', video: 'people_on_road', picture: '19_person_73', who: 'Person 73', end: 'It is only a trash can. Nobody is woken up.', real: false },
  { id: 'roof', name: 'The tricky one', icon: 'eye', video: 'morning_drop_off', picture: '19_person_33', who: 'Person 33', end: 'It is only roof equipment. Nobody is woken up.', real: false },
]
const BEFORE = 3, calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** One second look, step by step, on the real video: the agent watches, doubts, zooms in, and decides. */
export function SecondLook() {
  const [pick, setPick] = useState(CASES[0]), [round, setRound] = useState(0)
  return (
    <section className="panel closer-look">
      <Bar icon="zoom" title="See a second look on a real video" />
      <div className="chips" role="group" aria-label="Real examples">{CASES.map((c) => <button key={c.id} aria-pressed={pick === c && round > 0} onClick={() => { setPick(c); setRound(round + 1) }}><Icon name={c.icon} size={24} />{c.name}</button>)}</div>
      <Play key={pick.id + round} pick={pick} start={round > 0} again={() => setRound(round + 1)} />
    </section>
  )
}

function Play({ pick, start, again }: { pick: (typeof CASES)[number]; start: boolean; again: () => void }) {
  const { data } = useData<Source>(`/api/sources/${pick.video}`)
  const [step, setStep] = useState(-1)
  const video = useRef<HTMLVideoElement>(null)
  const first = data?.looks.findIndex((l) => l.image_before?.includes(pick.picture)) ?? -1
  const look = data?.looks[first], after = data?.looks.slice(first + 1) ?? []
  const compare = after.slice(0, after.findIndex((l) => l.step === 1) >>> 0).find((l) => l.action === 'compare')
  const frame = data?.frames.find((f) => f.id === look?.frame), box = frame?.objects.find((o) => o.name === pick.who)?.box, second = frame?.second ?? 0

  useEffect(() => {
    if (!start || !look || !box) return
    const v = video.current!, clocks: number[] = []
    const later = (ms: number, n: number) => clocks.push(window.setTimeout(() => setStep(n), ms))
    let on = true
    const stopAt = () => { // the video runs to the moment of the sighting, and waits there
      if (!on) return
      if (v.currentTime < second - 0.02 && !v.ended) return void requestAnimationFrame(stopAt)
      v.pause()
      v.currentTime = second
      setStep(1)
      later(4000, 2)
      later(7500, 3)
      if (compare) { later(11500, 4); later(16000, 5) } else later(11500, 5)
    }
    const go = () => { setStep(0); if (calm()) { v.currentTime = second; stopAt() } else v.play().then(stopAt, stopAt) }
    const seek = () => { v.addEventListener('seeked', go, { once: true }); v.currentTime = Math.max(0, second - BEFORE) }
    if (v.readyState) seek()
    else v.addEventListener('loadedmetadata', seek, { once: true }) // a video that is not loaded yet cannot jump
    return () => { on = false; clocks.forEach(clearTimeout); v.removeEventListener('loadedmetadata', seek); v.removeEventListener('seeked', go); v.pause() }
  }, [start, !!look, !!box]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!data || !look || !box) return <div className="stageview" />
  // The zoomed picture was cut from the 4K frame, five times as tall as the object. The video zooms to the same part
  const tall = Math.max(120 / 2160, (box[3] - box[1]) * 5), x = (box[0] + box[2]) / 2, y = (box[1] + box[3]) / 2
  const sure = [0, look.before, look.before, look.after, compare?.after ?? look.after, compare?.after ?? look.after][Math.max(0, step)]
  const steps: [IconName, string, string][] = [
    ['drone', 'The drone watches', 'This is the real video. The agent checks every second of it.'],
    ['ask', 'It sees something small', `Is that a person? It is ${percent(look.before)} sure. That is not enough to wake somebody up.`],
    ['zoom', 'It zooms in', 'The camera films in 4K. So the agent can look at a small part much closer.'],
    ['eye', 'It looks again', `${look.seen}. Now it is ${percent(look.after)} sure${look.after > 0.5 ? ' that this is a person' : ' that it could be a person'}.`],
    ...(compare ? [['memory', 'It compares more moments', `The zoom was wrong! In other moments of the video it is clear: ${compare.seen?.replace('Gemini sees ', '')}.`] as [IconName, string, string]] : []),
    [pick.real ? 'bell' : 'check', pick.real ? 'Alert' : 'No alert', pick.end],
  ]
  const now = step < 0 ? -1 : compare ? step : step === 5 ? 4 : step
  return (
    <div className="lookshow">
      <div className={`stageview at${step}`} style={{ '--x': `${x * 100}%`, '--y': `${y * 100}%`, '--times': 1 / tall, '--dx': `${(0.5 - x) * 100}%`, '--dy': `${(0.5 - y) * 100}%` } as CSSProperties}>
        <div className="camera">
          <video ref={video} src={data.video!} muted playsInline preload="auto" aria-label="Real drone video" />
          <i className="mark" style={{ left: `${box[0] * 100}%`, top: `${box[1] * 100}%`, width: `${(box[2] - box[0]) * 100}%`, height: `${(box[3] - box[1]) * 100}%` }} />
        </div>
        <img src={look.image_after!} alt={look.seen ?? ''} />
        {step < 0 && <button className="main begin" onClick={again}><Icon name="play" size={30} />Show me</button>}
        {step > 0 && <p className={`howsure ${sure > 0.5 ? '' : 'small'}`}><span>Sure that it is a person</span><i><u style={{ width: percent(sure) }} /></i><b>{percent(sure)}</b></p>}
      </div>
      <ol className="story" aria-live="polite">
        {steps.map(([icon, name, text], i) => <li key={name} className={i === now ? 'now' : i < now ? 'past' : ''}><Icon name={icon} size={34} /><div><b>{name}</b>{i <= now && <p>{text}</p>}</div></li>)}
        {step === 5 && <li className="again"><button onClick={again}>Play again</button></li>}
      </ol>
    </div>
  )
}
