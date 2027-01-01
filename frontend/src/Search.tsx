import { useEffect, useRef, useState } from 'react'
import { call, clock, day, place, useData, watch } from './api'
import { Icon } from './icons'
import { Matches, type Hybrid } from './Matches'
import { Head, Reveal, State } from './parts'
import type { Found, FoundAll, SourceCard } from './types'

const OBJECTS = [['', 'Anything'], ['person', 'People'], ['car', 'Cars'], ['truck', 'Trucks'], ['van', 'Vans'], ['fire', 'Smoke or fire'], ['crowd', 'Groups']]
const PLACES = ['main_gate', 'garage', 'fence', 'storage', 'entrance', 'driveway', 'bus_stop', 'service_road', 'car_park', 'drop_off', 'roof', 'grounds']
const IDEAS = ['guy in a blue shirt', 'red car', 'somebody hanging around at night', 'blue truck', 'person in a purple dress']
const FEW = innerWidth >= 1500 ? 6 : 4 // One full row, see wide.css

/** Words and filters together. The address can hold them, so the assistant can open a finished search. */
export function Search({ rest: [asked = ''] }: { rest: string[] }) {
  const given = new URLSearchParams(asked), first = (name: string, other = '') => useState(given.get(name) ?? other)
  const [text, setText] = first('text')
  const [words, setWords] = useState(text)
  const [type, setType] = first('type')
  const [zone, setZone] = first('zone')
  const [source, setSource] = first('source')
  const [start, setStart] = first('start', '00:00')
  const [end, setEnd] = first('end', '23:59')
  const list = useData<SourceCard[]>('/api/sources').data
  useEffect(() => { const wait = setTimeout(() => setWords(text.trim()), 250); return () => clearTimeout(wait) }, [text])
  const query = String(new URLSearchParams(Object.entries({ text: words, type, zone, source, start: start || '00:00', end: end || '23:59' }).filter(([, v]) => v)))
  const { data, error } = useData<FoundAll>(`/api/search?${query}`)
  const kept = useRef<FoundAll>(undefined) // the old frames stay until the new ones are there, so nothing flickers while typing
  if (data) kept.current = data
  const now = error ? undefined : data ?? kept.current
  const [deep, setDeep] = useState<{ asked: string; found?: Hybrid; error?: string }>()
  const turn = useRef(0)
  /** The thorough search runs when it is asked for, not at every key, because it uses AI. */
  const search = (asked: string) => {
    const me = ++turn.current
    asked = asked.trim()
    setWords(asked)
    if (asked.length < 2) return setDeep(undefined)
    setDeep({ asked })
    call<Hybrid>('/api/find', { text: asked, type: type || null, zone: zone || null, source: source || null, start: start || '00:00', end: end || '23:59' })
      .then((found) => turn.current === me && setDeep({ asked, found }), (e: Error) => turn.current === me && setDeep({ asked, error: e.message }))
  }
  useEffect(() => { if (given.get('text')) search(given.get('text')!) }, []) // eslint-disable-line react-hooks/exhaustive-deps -- a finished search from the address runs once
  useEffect(() => { if (deep && text.trim() !== deep.asked) { turn.current++; setDeep(undefined) } }, [text]) // eslint-disable-line react-hooks/exhaustive-deps
  const narrowed = zone || source || (start && start !== '00:00') || (end && end !== '23:59')
  const clear = () => { setText(''); setWords(''); setType(''); setZone(''); setSource(''); setStart('00:00'); setEnd('23:59') }

  const groups = new Map<string, Found[]>()
  const shelf = (f: Found) => (f.image ? f.source : 'text') // text frames share one shelf
  for (const f of now?.frames ?? []) groups.set(shelf(f), [...(groups.get(shelf(f)) ?? []), f])
  return (
    <>
      <Head title="Find a moment" lead="Type what you look for. Every frame is stored with its time, place and objects." icon="zoom" />
      <form className="filters" role="search" onSubmit={(e) => { e.preventDefault(); search(text) }}>
        <div className="finder">
          <Icon name="zoom" size={34} />
          <input type="search" value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder="guy in a blue shirt" aria-label="Search the recordings" />
          {text && <button type="button" className="wipe" onClick={() => { setText(''); setWords('') }} aria-label="Clear the search"><Icon name="close" size={16} /></button>}
          <button className="main">Search</button>
        </div>
        {!text && !type && !narrowed && <p className="ideas">Try {IDEAS.map((i) => <button type="button" className="link" key={i} onClick={() => { setText(i); search(i) }}>{i}</button>)}</p>}
        <fieldset><legend>What</legend><div className="chips">
          {OBJECTS.map(([v, name]) => <button type="button" key={v} aria-pressed={type === v} onClick={() => setType(v)}>{name}</button>)}
        </div></fieldset>
        <details open={!!narrowed || undefined}><summary>Place, recording and time</summary><div>
          <label>Place<select value={zone} onChange={(e) => setZone(e.target.value)}><option value="">Everywhere</option>{PLACES.map((p) => <option key={p} value={p}>{place(p)}</option>)}</select></label>
          <label>Recording<select value={source} onChange={(e) => setSource(e.target.value)}><option value="">All</option>{list?.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}</select></label>
          <label>From<input type="time" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <label>To<input type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></label>
        </div></details>
      </form>
      {deep && <Matches {...deep} />}
      {!deep && text.trim().length > 1 && <p className="ideas">Press Enter to also search by clothes, colour and meaning.</p>}
      {!now ? <State error={error} /> : (
        <div className="groups" aria-busy={!data}>
          <div className="understood" role="status">
            <b>{now.total} frame{now.total === 1 ? '' : 's'}</b>{deep && <span>by words and facts alone</span>}
            {now.total > now.frames.length && <span>first {now.frames.length} shown</span>}
            {now.words.map((w) => <i key={w}>{w}</i>)}
            {now.when && <i><Icon name="clock" size={18} />{now.when[0]} to {now.when[1]}</i>}
            {now.near && <span>No frame has all of this. These come closest.</span>}
          </div>
          {now.total === 0 && !deep && <div className="empty nothing"><p>Nothing fits. Try fewer words or a wider time.</p><p className="actions"><button onClick={clear}>Clear everything</button></p></div>}
          {[...groups].map(([id, frames]) => <Group key={id + query} frames={frames} />)}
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
