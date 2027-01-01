import { useState } from 'react'
import { clock, day, place, useData, watch } from './api'
import { Head, Reveal, State } from './parts'
import type { Found, SourceCard } from './types'

const OBJECTS = [['', 'Anything'], ['person', 'People'], ['car', 'Cars'], ['truck', 'Trucks'], ['van', 'Vans'], ['fire', 'Smoke or fire'], ['crowd', 'Groups']]
const PLACES = ['main_gate', 'garage', 'fence', 'storage', 'entrance', 'driveway', 'bus_stop', 'service_road', 'car_park', 'drop_off', 'roof', 'grounds']
const FEW = 4

export function Search({ rest: _ }: { rest: string[] }) {
  const [type, setType] = useState('')
  const [zone, setZone] = useState('')
  const [source, setSource] = useState('')
  const [start, setStart] = useState('00:00')
  const [end, setEnd] = useState('23:59')
  const list = useData<SourceCard[]>('/api/sources').data
  const query = new URLSearchParams(Object.entries({ type, zone, source, start: start || '00:00', end: end || '23:59' }).filter(([, v]) => v))
  const { data: found, error } = useData<Found[]>(`/api/search?${query}`)
  const groups = new Map<string, Found[]>()
  const shelf = (f: Found) => (f.image ? f.source : 'text') // text frames share one shelf
  for (const f of found ?? []) groups.set(shelf(f), [...(groups.get(shelf(f)) ?? []), f])
  return (
    <>
      <Head title="Find a moment" lead="Every frame is stored with its time, place and objects." icon="zoom" />
      <form className="filters" onSubmit={(e) => e.preventDefault()}>
        <fieldset><legend>What</legend><div className="chips">
          {OBJECTS.map(([v, name]) => <button type="button" key={v} aria-pressed={type === v} onClick={() => setType(v)}>{name}</button>)}
        </div></fieldset>
        <details><summary>Choose a place, recording or time</summary><div>
          <label>Place<select value={zone} onChange={(e) => setZone(e.target.value)}><option value="">Everywhere</option>{PLACES.map((p) => <option key={p} value={p}>{place(p)}</option>)}</select></label>
          <label>Recording<select value={source} onChange={(e) => setSource(e.target.value)}><option value="">All</option>{list?.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
          <label>From<input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label>To<input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        </div></details>
      </form>
      {!found ? <State error={error} /> : found.length === 0 ? <p className="empty">No frames match. Try another object or a wider time.</p> : (
        <div className="groups" key={String(query)}>
          <p className="hint" role="status">{found.length === 200 ? 'The first 200 frames' : `${found.length} frame${found.length > 1 ? 's' : ''}`} in {new Set(found.map((f) => f.source)).size} recording{new Set(found.map((f) => f.source)).size > 1 ? 's' : ''}</p>
          {[...groups].map(([id, frames]) => <Group key={id} frames={frames} />)}
        </div>
      )}
    </>
  )
}

/** One recording. Frames of a video look alike, so only a few are shown, spread over the whole recording. */
function Group({ frames }: { frames: Found[] }) {
  const [all, setAll] = useState(false)
  const text = !frames[0].image
  const few = text ? frames.slice(0, FEW) : frames.length <= FEW ? frames : Array.from({ length: FEW }, (_, i) => frames[Math.round((i * (frames.length - 1)) / (FEW - 1))])
  return (
    <section className="group">
      <header>
        <div><h2>{text ? 'Text scenarios' : frames[0].title}</h2><small>{day(frames[0].time)}</small></div>
        {frames.length > FEW && <button onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${frames.length}`}</button>}
      </header>
      <ul className="found">
        {(all ? frames : few).map((f, i) => (
          <Reveal key={f.source + f.id} i={i}><a href={watch(f.source, f.id)}>
            {f.image ? <span className="frame"><img src={f.image} alt="" loading="lazy" /></span> : <span className="frame noimage">{f.description}</span>}
            <time>{clock(f.time, true)}</time><span>{f.image ? f.description.split('. ')[0].replace(' in view.', '').replace(' in view', '') : f.title}</span>
          </a></Reveal>
        ))}
      </ul>
    </section>
  )
}
