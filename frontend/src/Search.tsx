import { useState } from 'react'
import { clock, day, place, useData, watch } from './api'
import { State } from './parts'
import type { Found, SourceCard } from './types'

const OBJECTS = [['', 'Anything'], ['person', 'People'], ['car', 'Cars'], ['truck', 'Trucks'], ['van', 'Vans'], ['fire', 'Smoke or fire'], ['crowd', 'Groups']]
const PLACES = ['main_gate', 'garage', 'fence', 'storage', 'entrance', 'driveway', 'bus_stop', 'service_road', 'car_park', 'drop_off', 'roof', 'grounds']

export function Search({ rest: _ }: { rest: string[] }) {
  const [type, setType] = useState('')
  const [zone, setZone] = useState('')
  const [source, setSource] = useState('')
  const [start, setStart] = useState('00:00')
  const [end, setEnd] = useState('23:59')
  const list = useData<SourceCard[]>('/api/sources').data
  const query = new URLSearchParams(Object.entries({ type, zone, source, start: start || '00:00', end: end || '23:59' }).filter(([, v]) => v))
  const { data: found, error } = useData<Found[]>(`/api/search?${query}`)
  return (
    <>
      <h1>Find a moment</h1>
      <p className="lead">Every frame is stored with its time, place and objects.</p>
      <form className="filters" onSubmit={(e) => e.preventDefault()}>
        <fieldset><legend>What</legend><div className="chips">
          {OBJECTS.map(([v, name]) => <button type="button" key={v} aria-pressed={type === v} onClick={() => setType(v)}>{name}</button>)}
        </div></fieldset>
        <label>Where<select value={zone} onChange={(e) => setZone(e.target.value)}><option value="">Everywhere</option>{PLACES.map((p) => <option key={p} value={p}>{place(p)}</option>)}</select></label>
        <label>Recording<select value={source} onChange={(e) => setSource(e.target.value)}><option value="">All</option>{list?.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
        <label>From<input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label>To<input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
      </form>
      {!found ? <State error={error} /> : found.length === 0 ? <p className="empty">No frames match. Try another object or a wider time.</p> : (
        <>
          <p className="hint" role="status">{found.length === 200 ? 'The first 200 frames' : `${found.length} frame${found.length > 1 ? 's' : ''}`}</p>
          <ul className="found">
            {found.map((f) => (
              <li key={f.source + f.id}><a href={watch(f.source, f.id)}>
                {f.image ? <img src={f.image} alt="" loading="lazy" /> : <span className="noimage">Text frame</span>}
                <b>{clock(f.time, true)}</b><small>{day(f.time)}, {f.title}</small><span>{f.description}</span>
              </a></li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
